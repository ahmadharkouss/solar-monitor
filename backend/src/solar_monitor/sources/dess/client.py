"""Read-only HTTP client for the Eybond cloud behind SmartESS / DessMonitor.

Protocol reverse-engineered by the community; see
andreas-glaser/ha-dessmonitor and Antoxa1081/home-assistant-dess-monitor.

Signing
-------
  login:  sign = sha1(salt + sha1(password) + "&action=authSource&...")
  others: sign = sha1(salt + secret + token + "&action=<name>&...")
Values are percent-encoded *before* signing so the signed string is byte for
byte what goes on the wire.

Login
-----
Since Dec 2026 the DESS web app logs in through the PPR (ValueClouds) service.
Accounts migrated there reject legacy tokens with err=4, so PPR is tried first
and the legacy ``authSource`` GET is the fallback. The token/secret pair from
either login signs ordinary ``?action=`` requests the same way.

Safety
------
Only actions in READ_ONLY_ACTIONS can be sent. Anything else (e.g. ctrlDevice)
raises before a request is built. Credentials, tokens and signed URLs are never
logged or put into exception messages.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

import requests

log = logging.getLogger(__name__)
# urllib3 logs full URLs (with token + signature) at DEBUG. Keep it quiet.
logging.getLogger("urllib3").setLevel(logging.WARNING)

AUTH_ACTION = "authSource"
READ_ONLY_ACTIONS = frozenset(
    {
        "webQueryDeviceEs",  # list devices with summary (outpower, energyToday)
        "queryPlants",
        "webQueryCollectorsEs",
        "queryCollectorDevices",
        "querySPDeviceLastData",  # live values grouped by section
        "queryDeviceLastData",  # live values as a flat list
        "webQueryDeviceEnergyFlowEs",  # energy-flow view used by the app
        "queryDeviceDataOneDayPaging",  # one-day history
    }
)

ERR_SIGN = 4
ERR_NO_RECORD = 12
ERR_TOKEN = 10
RATE_LIMIT_CODES = frozenset({3, 9})
REFRESH_MARGIN_S = 3600  # renew an hour before expiry
SIGN_RETRY_MIN_TOKEN_AGE_S = 300
PPR_DEFAULT_LIFETIME_S = 86400  # PPR login reports no expiry: renew daily

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
)


class DessError(Exception):
    """Cloud or transport failure. ``code`` is the cloud's ``err`` when known."""

    def __init__(self, message: str, code: int | None = None, action: str | None = None):
        super().__init__(message)
        self.code = code
        self.action = action


class AuthError(DessError):
    """Token rejected or login failed."""


class RateLimitError(DessError):
    """Cloud asked us to slow down (err 3 / 9)."""


class TransportError(DessError):
    """Network failure, HTTP error or non-JSON body."""


class NetworkError(TransportError):
    """The cloud could not be reached: connection refused, dropped or timed out."""


# The route to the cloud drops some connections; a retry a few seconds later
# usually gets through. These retry one failed request, they do not poll more.
NET_RETRY_DELAYS_S = (15, 30)
CONNECT_TIMEOUT_S = 10  # a healthy connection opens in well under a second


@dataclass
class Device:
    pn: str  # datalogger (collector) serial
    sn: str  # inverter serial
    devcode: int
    devaddr: int
    alias: str = ""
    status: int | None = None

    def params(self) -> dict[str, str]:
        return {
            "pn": self.pn,
            "sn": self.sn,
            "devcode": str(self.devcode),
            "devaddr": str(self.devaddr),
        }


def _sha1(s: str) -> str:
    return hashlib.sha1(s.encode()).hexdigest()


def _action_string(action: str, params: dict[str, Any] | None) -> str:
    out = f"&action={action}"
    for k, v in (params or {}).items():
        out += f"&{k}={quote_plus(str(v), safe='@')}"  # web app leaves @ as-is
    return out


class DessClient:
    def __init__(
        self,
        username: str,
        password: str,
        *,
        base_url: str = "https://api.dessmonitor.com/public/",
        ppr_login_url: str = "https://api.valueclouds.com/ppr/web/dis/account/pub/authSource",
        company_key: str = "bnrl_frRFjEz8Mkn",
        token_cache: str | Path | None = ".cache/dess_token.json",
        timeout_s: float = 45,
    ):
        if not username or not password:
            raise ValueError("DESS_USERNAME / DESS_PASSWORD are not set")
        self._usr = username
        self._pwd_sha1 = _sha1(password)  # the plain password is not kept
        self.base_url = base_url if base_url.endswith("/") else base_url + "/"
        self.ppr_login_url = ppr_login_url
        self.company_key = company_key
        self.timeout = (min(CONNECT_TIMEOUT_S, timeout_s), timeout_s)
        self._cache_path = Path(token_cache) if token_cache else None
        self._http = requests.Session()
        self._http.headers.update(
            {"User-Agent": USER_AGENT, "Referer": "https://www.dessmonitor.com/"}
        )
        self.token: str | None = None
        self.secret: str | None = None
        self.issued_at = 0
        self.expires_at = 0
        self.login_method: str | None = None
        self._load_cache()

    # ------------------------------------------------------------ token cache

    def _load_cache(self) -> None:
        if not self._cache_path or not self._cache_path.exists():
            return
        try:
            d = json.loads(self._cache_path.read_text())
        except (OSError, ValueError):
            return
        # A token is tied to the account and host that issued it.
        if d.get("usr_hash") != _sha1(self._usr) or d.get("base_url") != self.base_url:
            return
        self.token, self.secret = d.get("token"), d.get("secret")
        self.issued_at = int(d.get("issued_at", 0))
        self.expires_at = int(d.get("expires_at", 0))
        self.login_method = d.get("login_method")
        if self.token_valid():
            log.info("Using cached token (%s login), valid %d s more",
                     self.login_method, self.expires_at - time.time())

    def _save_cache(self) -> None:
        if not self._cache_path:
            return
        self._cache_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "usr_hash": _sha1(self._usr),
            "base_url": self.base_url,
            "token": self.token,
            "secret": self.secret,
            "issued_at": self.issued_at,
            "expires_at": self.expires_at,
            "login_method": self.login_method,
        }
        tmp = self._cache_path.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(payload, f)
        os.replace(tmp, self._cache_path)

    def _clear_token(self) -> None:
        self.token = self.secret = None
        self.issued_at = self.expires_at = 0
        if self._cache_path and self._cache_path.exists():
            self._cache_path.unlink()

    def token_valid(self) -> bool:
        return bool(self.token and self.secret) and time.time() < self.expires_at - REFRESH_MARGIN_S

    # ------------------------------------------------------------- transport

    def _get_json(self, url: str, action: str) -> dict[str, Any]:
        try:
            r = self._http.get(url, timeout=self.timeout)
        except (requests.ConnectionError, requests.Timeout) as e:
            # The exception text contains the signed URL: report only its type.
            raise NetworkError(f"{type(e).__name__} during {action}", action=action) from None
        except requests.RequestException as e:
            # The exception text contains the signed URL: report only its type.
            raise TransportError(f"{type(e).__name__} during {action}", action=action) from None
        if r.status_code >= 400:
            raise TransportError(f"HTTP {r.status_code} during {action}", r.status_code, action)
        try:
            body = r.json()
        except ValueError:
            raise TransportError(f"non-JSON response during {action}", r.status_code, action) from None
        if not isinstance(body, dict) or "err" not in body:
            raise TransportError(f"unexpected envelope during {action}", action=action)
        return body

    @staticmethod
    def _raise_for_envelope(body: dict[str, Any], action: str) -> None:
        code = body.get("err")
        if code == 0:
            return
        msg = f"{body.get('desc', 'error')} (err={code}, action={action})"
        if code == ERR_TOKEN:
            raise AuthError(msg, code, action)
        if code in RATE_LIMIT_CODES:
            raise RateLimitError(msg, code, action)
        raise DessError(msg, code, action)

    # ----------------------------------------------------------------- login

    def login(self) -> None:
        """Get a fresh token: PPR first, legacy authSource as fallback."""
        self._clear_token()
        try:
            self._login_ppr()
        except DessError as e:
            log.info("PPR login failed (%s); trying legacy authSource", e)
            self._login_legacy()
        self._save_cache()
        log.info("Logged in (%s), token valid %d s", self.login_method,
                 self.expires_at - self.issued_at)

    def _login_ppr(self) -> None:
        salt = str(int(time.time() * 1000))
        payload = {
            "sign": _sha1(f"{salt}{self._pwd_sha1}{AUTH_ACTION}"),
            "salt": salt,
            "usr": self._usr,
            "source": 1,
            "company-key": self.company_key,
        }
        headers = {"Content-Type": "application/json", "project": "DESS", "i18n": "en_US"}
        try:
            r = self._http.post(self.ppr_login_url, json=payload, headers=headers,
                                timeout=self.timeout)
        except requests.RequestException as e:
            raise TransportError(f"{type(e).__name__} during PPR login", action="ppr") from None
        if r.status_code >= 400:
            raise TransportError(f"HTTP {r.status_code} during PPR login", r.status_code, "ppr")
        try:
            body = r.json()
        except ValueError:
            raise TransportError("non-JSON PPR login response", action="ppr") from None
        data = body.get("data") if isinstance(body, dict) else None
        if not isinstance(data, dict) or body.get("code") != 0 \
                or not data.get("token") or not data.get("secret"):
            code = body.get("code") if isinstance(body, dict) else None
            msg = (body.get("message") or body.get("errorMessage") or "") if isinstance(body, dict) else ""
            raise AuthError(f"PPR login rejected (code={code}) {msg}".strip(), code, "ppr")
        self._set_token(data, method="ppr", default_life=PPR_DEFAULT_LIFETIME_S)

    def _login_legacy(self) -> None:
        params = {"usr": self._usr, "source": "1", "company-key": self.company_key}
        salt = str(int(time.time() * 1000))
        a = _action_string(AUTH_ACTION, params)
        sign = _sha1(f"{salt}{self._pwd_sha1}{a}")
        body = self._get_json(f"{self.base_url}?sign={sign}&salt={salt}{a}", AUTH_ACTION)
        if body.get("err") != 0:
            raise AuthError(f"login rejected: {body.get('desc')} (err={body.get('err')})",
                            body.get("err"), AUTH_ACTION)
        dat = body.get("dat") or {}
        if not dat.get("token") or not dat.get("secret"):
            raise AuthError("login response had no token", action=AUTH_ACTION)
        self._set_token(dat, method="legacy", default_life=7 * 86400)

    def _set_token(self, dat: dict[str, Any], *, method: str, default_life: int) -> None:
        now = int(time.time())
        try:
            life = int(dat.get("expire") or default_life)
        except (TypeError, ValueError):
            life = default_life
        self.token, self.secret = str(dat["token"]), str(dat["secret"])
        self.issued_at, self.expires_at = now, now + life
        self.login_method = method

    # --------------------------------------------------------------- request

    def request(self, action: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        """Signed read-only call. Returns the full envelope ({err, desc, dat})."""
        if action not in READ_ONLY_ACTIONS:
            raise PermissionError(f"action '{action}' is not on the read-only allowlist")
        if not self.token_valid():
            self.login()
        try:
            return self._signed(action, params)
        except DessError as e:
            stale_sign = (e.code == ERR_SIGN
                          and time.time() - self.issued_at > SIGN_RETRY_MIN_TOKEN_AGE_S)
            if not (isinstance(e, AuthError) or stale_sign):
                raise
            log.info("Token rejected (err=%s); logging in again", e.code)
            self.login()
            return self._signed(action, params)

    def _signed(self, action: str, params: dict[str, Any] | None) -> dict[str, Any]:
        for delay in NET_RETRY_DELAYS_S:
            try:
                return self._signed_once(action, params)
            except NetworkError as e:
                log.info("%s; retrying in %ds", e, delay)
                time.sleep(delay)
        return self._signed_once(action, params)

    def _signed_once(self, action: str, params: dict[str, Any] | None) -> dict[str, Any]:
        assert self.token and self.secret
        salt = str(int(time.time() * 1000))
        a = _action_string(action, params)
        sign = _sha1(f"{salt}{self.secret}{self.token}{a}")
        url = f"{self.base_url}?sign={sign}&salt={salt}&token={self.token}{a}"
        body = self._get_json(url, action)
        self._raise_for_envelope(body, action)
        return body

    # ------------------------------------------------------------ public API

    def list_devices(self) -> list[Device]:
        body = self.request("webQueryDeviceEs",
                            {"i18n": "en_US", "source": "1", "page": "0", "pagesize": "50"})
        out = []
        for d in (body.get("dat") or {}).get("device", []):
            out.append(Device(pn=str(d.get("pn", "")), sn=str(d.get("sn", "")),
                              devcode=int(d.get("devcode", 0)), devaddr=int(d.get("devaddr", 0)),
                              alias=str(d.get("devalias", "")), status=d.get("status")))
        return out

    def list_devices_raw(self) -> dict[str, Any]:
        return self.request("webQueryDeviceEs",
                            {"i18n": "en_US", "source": "1", "page": "0", "pagesize": "50"})

    def get_latest_data(self, device: Device) -> dict[str, Any]:
        """Live values grouped by section (querySPDeviceLastData). Full envelope."""
        return self.request("querySPDeviceLastData",
                            {"i18n": "en_US", "source": "1", **device.params()})

    def get_last_data_flat(self, device: Device) -> dict[str, Any]:
        return self.request("queryDeviceLastData", {"i18n": "en_US", **device.params()})

    def get_energy_flow(self, device: Device) -> dict[str, Any]:
        return self.request("webQueryDeviceEnergyFlowEs",
                            {"i18n": "en_US", "source": "1", **device.params()})


    def get_day_history(self, device: Device, day: str, page: int = 0,
                        pagesize: int = 100) -> dict[str, Any]:
        """One page of a day's history (``day`` = YYYY-MM-DD, plant-local).
        Raises DessError with code 12 (ERR_NO_RECORD) when there is none."""
        return self.request("queryDeviceDataOneDayPaging", {
            "i18n": "en_US", "source": "1", "page": str(page), "pagesize": str(pagesize),
            "date": day, **device.params()})

REDACT_KEYS = frozenset({"token", "secret", "sign", "salt", "usr", "uid", "pwd", "password",
                         "company-key", "email", "mobile", "phone", "tel"})


def redact(obj: Any) -> Any:
    """Recursively replace credential-like values with '<redacted>'."""
    if isinstance(obj, dict):
        return {k: ("<redacted>" if k.lower() in REDACT_KEYS else redact(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [redact(v) for v in obj]
    return obj

