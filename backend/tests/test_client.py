import pytest

from solar_monitor.sources.dess.client import DessClient, _action_string, _sha1, redact


def test_read_only_allowlist():
    c = DessClient("u", "p", token_cache=None)
    with pytest.raises(PermissionError):
        c.request("ctrlDevice", {"id": "x", "val": "1"})


def test_action_string_keeps_at_sign():
    assert _action_string("authSource", {"usr": "a+b@x.com"}) == "&action=authSource&usr=a%2Bb@x.com"


def test_redact():
    out = redact({"dat": {"token": "t", "secret": "s", "usr": "me", "rows": [{"uid": 1, "val": "2"}]}})
    assert out == {"dat": {"token": "<redacted>", "secret": "<redacted>", "usr": "<redacted>",
                           "rows": [{"uid": "<redacted>", "val": "2"}]}}


def test_token_cache_is_private(tmp_path):
    path = tmp_path / "t.json"
    c = DessClient("u", "p", token_cache=path)
    c._set_token({"token": "tk", "secret": "sc", "expire": 604800}, method="legacy", default_life=1)
    c._save_cache()
    assert path.stat().st_mode & 0o777 == 0o600
    assert DessClient("u", "p", token_cache=path).token_valid()
    assert not DessClient("someone-else", "p", token_cache=path).token_valid()
    assert _sha1("p") not in path.read_text()


class _Resp:
    status_code = 200

    def json(self):
        return {"err": 0, "dat": {}}


def _client_with_flaky_http(monkeypatch, failures):
    import requests

    from solar_monitor.sources.dess import client as mod

    monkeypatch.setattr(mod.time, "sleep", lambda s: None)
    c = DessClient("u", "p", token_cache=None)
    c._set_token({"token": "tk", "secret": "sc", "expire": 604800}, method="legacy", default_life=1)
    calls = []

    def get(url, timeout):
        calls.append(url)
        if len(calls) <= failures:
            raise requests.ConnectTimeout("signed url here")
        return _Resp()

    monkeypatch.setattr(c._http, "get", get)
    return c, calls, mod


def test_network_error_is_retried(monkeypatch):
    c, calls, _ = _client_with_flaky_http(monkeypatch, failures=2)
    assert c.request("queryPlants", {})["err"] == 0
    assert len(calls) == 3


def test_network_error_gives_up_after_retries(monkeypatch):
    c, calls, mod = _client_with_flaky_http(monkeypatch, failures=99)
    with pytest.raises(mod.NetworkError) as e:
        c.request("queryPlants", {})
    assert len(calls) == 3
    assert "signed url" not in str(e.value)


def test_unreachable_backoff_is_capped():
    from solar_monitor.config import PollerSettings
    from solar_monitor.services.poller import Poller
    from solar_monitor.sources.base import SourceError, Unreachable

    p = Poller(None, None, PollerSettings(interval_s=300, max_backoff_s=3600, network_max_backoff_s=600,
                                 backfill_days=7, embedded=True), None)
    p.failures = 4
    assert p.next_delay(Unreachable("x")) == 600
    assert p.next_delay(SourceError("x")) == 2400
