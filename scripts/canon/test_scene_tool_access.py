#!/usr/bin/env python3
"""장면 승인 도구(`tool/server.py`)의 접근 방식별 동작. host python3 · 표준 unittest만.

서버를 import하면 `ds`·`ap`·`at`의 폴더 상수가 바뀌어 다른 테스트에 번진다 — 서브프로세스로 띄운다.
명세·곁파일·산출·용어집은 임시 폴더로 갈아끼우고, GPU와 AI는 가짜를 쓴다.
"""
import http.client
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import unittest

from test_scene_state import approved, spec
from tool.uat_scene_tool import free_port, wait_up

CANON = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(CANON, "tool", "server.py")
EMAIL = "you@example.com"
MAIL = "Cf-Access-Authenticated-User-Email"
TOKEN = "X-Scene-Token"
SCENE = "/api/scenes/t"
LIST = ("GET", "/api/scenes", None)
PATCH = ("PATCH", f"{SCENE}/stages/S1", {"prompt": "새 문구"})
APPROVE = ("POST", f"{SCENE}/approve", {"kind": "ladder", "ladder": "verses"})
# 자물쇠 안의 길. 그림은 없는 파일이라 들어가면 404다 — 403은 자물쇠가 낸 것이다.
LOCKED = [LIST, PATCH, APPROVE,
          ("POST", f"{SCENE}/attempts", {"stage": "S1", "seeds": [42]}),
          ("DELETE", f"{SCENE}/attempts/a001/11", None),
          ("POST", "/api/gloss", {"prompt": "an unseen wording", "neg": []}),
          ("GET", "/img/.forge/reports/scene-tool-access-none.png", None)]


class Access(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="scene-tool-access-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.token = secrets.token_urlsafe(16)
        sp, side = approved(spec())
        del sp["approved"], sp["stages"][0]["approved"]
        self.write("scenes/t.json", sp)
        self.write("attempts/t.json", side)
        self.write("glossary.json", {"frag": {}, "neg": {}})

    def write(self, rel, obj):
        p = os.path.join(self.tmp, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False)

    def files(self):
        out = {}
        for d, _, names in os.walk(self.tmp):
            for n in names:
                with open(os.path.join(d, n), "rb") as fh:
                    out[os.path.relpath(os.path.join(d, n), self.tmp)] = fh.read()
        return out

    def saved_spec(self):
        return json.loads(self.files()["scenes/t.json"])

    def start(self, **conf):
        """서버를 띄운다. 포트를 열기 전에 끝나면 `wait_up`이 출력을 실어 RuntimeError를 낸다."""
        self.port = free_port()
        env = {k: v for k, v in os.environ.items() if not k.startswith("SCENE_TOOL_")}
        conf = {"PORT": self.port, "FAKE_GEN": 1, "FAKE_AI": 1, "OUT_DIR": os.path.join(self.tmp, "out"),
                "SCENES_DIR": os.path.join(self.tmp, "scenes"), "ATTEMPTS_DIR": os.path.join(self.tmp, "attempts"),
                "GLOSSARY": os.path.join(self.tmp, "glossary.json"), **conf}
        env.update({f"SCENE_TOOL_{k}": str(v) for k, v in conf.items()})
        self.proc = subprocess.Popen([sys.executable, SERVER], env=env, text=True,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.addCleanup(self.stop, self.proc)
        wait_up(self.port, self.proc)

    def stop(self, proc):
        proc.kill()
        proc.communicate()

    def call(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        try:
            c.request(method, path, json.dumps(body).encode() if body else None, headers or {})
            r = c.getresponse()
            r.read()
            return r.status
        finally:
            c.close()

    def assert_shell_open(self):
        self.assertEqual([self.call("GET", "/"), self.call("GET", "/health")], [200, 200])

    def assert_refuses_to_start(self, why, **conf):
        with self.assertRaisesRegex(RuntimeError, why):
            self.start(**conf)
        self.assertNotIn(self.proc.returncode, (0, None))

    # -- 켜지는 조건 --
    def test_network_bind_needs_token(self):
        self.assert_refuses_to_start("루프백 밖이면 SCENE_TOOL_TOKEN이 있어야 한다", BIND="0.0.0.0", USERS=EMAIL)

    def test_network_bind_needs_some_lock(self):
        self.assert_refuses_to_start("하나는 있어야 한다", BIND="0.0.0.0")

    def test_network_bind_refuses_dev(self):
        self.assert_refuses_to_start("SCENE_TOOL_DEV=1은 루프백에서만", BIND="0.0.0.0", DEV=1, TOKEN=self.token)

    # -- 들어가는 조건 --
    def test_network_bind_opens_with_token_only(self):
        self.start(BIND="0.0.0.0", USERS=EMAIL, TOKEN=self.token)
        before = self.files()
        for headers in ({}, {MAIL: EMAIL}, {MAIL: EMAIL, TOKEN: "x" + self.token}):
            for method, path, body in LOCKED:
                with self.subTest(method=method, path=path, headers=sorted(headers)):
                    self.assertEqual(self.call(method, path, body, headers), 403)
        self.assertEqual(self.files(), before)
        self.assert_shell_open()

        self.assertEqual(self.call("GET", f"/api/scenes?t={self.token}"), 200)
        self.assertEqual(self.call(*LIST, {TOKEN: self.token}), 200)
        self.assertEqual(self.call(*PATCH, {TOKEN: self.token}), 200)
        self.assertEqual(self.saved_spec()["stages"][0]["prompt"], "새 문구")
        self.assertEqual(self.call(*APPROVE, {MAIL: EMAIL, TOKEN: self.token}), 200)
        self.assertEqual(self.saved_spec()["approved"]["verses"]["by"], "phone")

    def test_loopback_opens_with_listed_email(self):
        self.start(USERS=EMAIL)
        self.assertEqual(self.call(*LIST), 403)
        self.assertEqual(self.call(*LIST, {MAIL: "other@example.com"}), 403)
        self.assertEqual(self.call(*LIST, {MAIL: EMAIL}), 200)
        self.assertEqual(self.call(*APPROVE, {MAIL: EMAIL}), 200)
        self.assertEqual(self.saved_spec()["approved"]["verses"]["by"], EMAIL)
        self.assert_shell_open()

    def test_loopback_opens_with_token(self):
        self.start(TOKEN=self.token)
        self.assertEqual(self.call(*LIST), 403)
        self.assertEqual(self.call(*LIST, {TOKEN: self.token}), 200)
        self.assert_shell_open()


if __name__ == "__main__":
    unittest.main()
