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
