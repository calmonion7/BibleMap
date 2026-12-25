#!/usr/bin/env python3
"""claude -p 를 부르는 canon 스크립트 7개가 공용 래퍼(taebro-infra bin/claude-p)로 연결됐는지 — hub-claude-p-swap 3/5.

  python3 -B scripts/canon/test_claude_p.py -v        (pytest 가 없는 환경이라 unittest)

  ① 헬퍼 claude_p: 해석 순서 CLAUDE_BIN(환경) > 래퍼(실행 가능할 때) > claude, claude_env 가 CLAUDE_P_TAG 를 더한다
  ② 7개 파일에 "claude" 리터럴 호출이 없고 claude_env("biblemap/<이름>")이 있다
  ③ 실제 함수(judge_vlm._claude · compose.translate)를 가짜 claude 로 불러 환경에 꼬리표가 실려 가는지
  ④ 7곳의 실제 호출 인자 모양이 래퍼를 지나도 순서 그대로다(가변 인자 옵션 --allowedTools 는 뒤따르는 프롬프트를 삼키므로 순서가 곧 정확성)
이 호스트의 래퍼 설치(~/runtime/taebro-infra/bin/claude-p)에 의존하는 ④는 래퍼가 없으면 건너뛴다.
"""
import importlib
import os
import re
import stat
import subprocess
import sys
import tempfile
import unittest

CANON = os.path.dirname(os.path.abspath(__file__))
for p in (CANON, os.path.join(CANON, "batch"), os.path.join(CANON, "tool")):
    if p not in sys.path:
        sys.path.insert(0, p)

WRAPPER_REAL = os.environ.get("CLAUDE_P_WRAPPER") or os.path.expanduser("~/runtime/taebro-infra/bin/claude-p")

# (canon 기준 상대 경로, 꼬리표) — 호출 줄이 있는 파일과 꼬리표. 찾기: git grep -nE '<리터럴>' -- 'scripts/canon/**.py' (아래 LITERAL 참고)
SITES = [
    ("batch/judge_items.py", "biblemap/judge-items"),
    ("batch/judge_spec.py", "biblemap/judge-spec"),
    ("batch/judge_vlm.py", "biblemap/judge-vlm"),
    ("check_face_judge.py", "biblemap/check-face-judge"),
    ("check_face_scale.py", "biblemap/check-face-scale"),
    ("judge_face_canon.py", "biblemap/judge-face-canon"),
    ("tool/compose.py", "biblemap/scene-tool-compose"),
]
# 옛 호출 리터럴(소스에 그대로 쓰면 감사 정규식에 걸리니 이어 붙여 만든다)
LITERAL = re.compile(r'\["' + 'claude"' + r'|SCENE_TOOL_CLAUDE", *"' + 'claude"')


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def make_exec(dirpath, name, body):
    path = os.path.join(dirpath, name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)
    return path


class Helper(unittest.TestCase):
    def setUp(self):
        self.saved = {k: os.environ.get(k) for k in ("CLAUDE_BIN", "CLAUDE_P_WRAPPER", "CLAUDE_P_TAG")}
        for k in self.saved:
            os.environ.pop(k, None)
        self.tmp = tempfile.mkdtemp(prefix="claude-p-test-")
        import claude_p
        self.cp = importlib.reload(claude_p)

    def tearDown(self):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_env_claude_bin_wins(self):
        w = make_exec(self.tmp, "wrap", "#!/bin/sh\n")
        os.environ["CLAUDE_P_WRAPPER"] = w
        os.environ["CLAUDE_BIN"] = "/fake/claude"
        self.assertEqual(self.cp.claude_bin(), "/fake/claude")

    def test_wrapper_when_executable(self):
        w = make_exec(self.tmp, "wrap", "#!/bin/sh\n")
        os.environ["CLAUDE_P_WRAPPER"] = w
        self.assertEqual(self.cp.claude_bin(), w)

    def test_plain_claude_when_wrapper_missing(self):
        os.environ["CLAUDE_P_WRAPPER"] = os.path.join(self.tmp, "없음")
        self.assertEqual(self.cp.claude_bin(), "claude")

    def test_plain_claude_when_wrapper_not_executable(self):
        w = make_exec(self.tmp, "wrap", "#!/bin/sh\n")
        os.chmod(w, 0o644)
        os.environ["CLAUDE_P_WRAPPER"] = w
        self.assertEqual(self.cp.claude_bin(), "claude")

    def test_claude_env_adds_tag_and_keeps_rest_without_mutating(self):
        os.environ["KEEP_ME"] = "1"
        before = dict(os.environ)
        env = self.cp.claude_env("biblemap/x")
        self.assertEqual(env["CLAUDE_P_TAG"], "biblemap/x")
        self.assertEqual(env["KEEP_ME"], "1")
        self.assertEqual(dict(os.environ), before)
        os.environ.pop("KEEP_ME")


class Static(unittest.TestCase):
    def test_every_site_uses_helper_and_has_no_literal(self):
        for rel, tag in SITES:
            src = read(os.path.join(CANON, rel))
            self.assertIsNone(LITERAL.search(src), "%s: 옛 claude 호출 리터럴이 남아 있다" % rel)
            self.assertIn("import claude_p", src, "%s: claude_p 를 불러오지 않는다" % rel)
            self.assertIn('claude_env("%s")' % tag, src, "%s: 꼬리표 %s 가 없다" % (rel, tag))


class Behavior(unittest.TestCase):
    """실제 함수를 가짜 claude 로 불러, 하위 프로세스 환경에 꼬리표가 실려 가는지 본다."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="claude-p-beh-")
        self.envfile = os.path.join(self.tmp, "env.txt")
        self.fake = make_exec(self.tmp, "fake-claude",
                              '#!/bin/sh\nenv > "%s"\necho \'{"a": "b"}\'\n' % self.envfile)
        self.saved = {k: os.environ.get(k) for k in ("CLAUDE_BIN", "CLAUDE_P_TAG", "SCENE_TOOL_CLAUDE", "SCENE_TOOL_FAKE_AI")}
        os.environ.pop("SCENE_TOOL_FAKE_AI", None)
        os.environ.pop("CLAUDE_P_TAG", None)

    def tearDown(self):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def tag_seen(self):
        for line in read(self.envfile).splitlines():
            if line.startswith("CLAUDE_P_TAG="):
                return line.split("=", 1)[1]
        return None

    def test_judge_vlm_claude_carries_tag(self):
        os.environ["CLAUDE_BIN"] = self.fake
        import claude_p
        importlib.reload(claude_p)
        import judge_vlm
        importlib.reload(judge_vlm)
        judge_vlm._claude("한 글자")
        self.assertEqual(self.tag_seen(), "biblemap/judge-vlm")

    def test_compose_translate_carries_tag_and_respects_scene_tool_claude(self):
        os.environ["SCENE_TOOL_CLAUDE"] = self.fake
        import claude_p
        importlib.reload(claude_p)
        import compose
        importlib.reload(compose)
        got = compose.translate(["a"])
        self.assertEqual(got, {"a": "b"})
        self.assertEqual(self.tag_seen(), "biblemap/scene-tool-compose")


@unittest.skipUnless(os.access(WRAPPER_REAL, os.X_OK), "래퍼 미설치: %s" % WRAPPER_REAL)
class ShapeThroughRealWrapper(unittest.TestCase):
    """각 호출의 실제 인자 모양을 진짜 래퍼에 통과시켜, 래퍼가 더하는 플래그를 빼면 원본과 순서가 같은지 본다."""

    SHAPES = {
        "judge-items": ["-p", "프롬프트 글", "--model", "sonnet", "--output-format", "json", "--allowedTools", "Read", "--add-dir", "/d",
                        "--no-session-persistence", "--strict-mcp-config", "--disable-slash-commands"],
        "judge-spec": ["-p", "--model", "sonnet", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config",
                       "--disable-slash-commands", "--allowedTools", ""],
        "judge-vlm": ["-p", "프롬프트 글", "--output-format", "text"],
        "judge-vlm-img": ["-p", "프롬프트 글", "--output-format", "text", "--allowedTools", "Read", "--add-dir", "/d"],
        "check-face-judge": ["-p", "프롬프트 글", "--output-format", "text", "--allowedTools", "Read", "--add-dir", "/a", "--add-dir", "/b"],
        "check-face-scale": ["-p", "프롬프트 글", "--output-format", "text", "--allowedTools", "Read", "--add-dir", "/d"],
        "judge-face-canon": ["-p", "프롬프트 글", "--output-format", "text", "--allowedTools", "Read", "--add-dir", "/d1", "--add-dir", "/d2"],
        "scene-tool-compose": ["-p", "프롬프트 글"],
    }
    ADDED = ("--verbose", "--no-session-persistence", "--output-format")

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="claude-p-shape-")
        self.argv = os.path.join(self.tmp, "argv.txt")
        self.fake = make_exec(self.tmp, "fake-claude",
                              '#!/bin/sh\nprintf \'%%s\\n\' "$@" > "%s"\n'
                              'echo \'{"type":"result","subtype":"success","is_error":false,"result":"ok","modelUsage":{}}\'\n' % self.argv)

    @staticmethod
    def strip(tokens):
        out, i = [], 0
        while i < len(tokens):
            if tokens[i] == "--output-format":
                i += 2
                continue
            if tokens[i] in ("--verbose", "--no-session-persistence"):
                i += 1
                continue
            out.append(tokens[i])
            i += 1
        return out

    def run_shape(self, name):
        shape = self.SHAPES[name]
        env = dict(os.environ, CLAUDE_BIN=self.fake, CLAUDE_USAGE_DIR=os.path.join(self.tmp, "usage"))
        stdin = "프롬프트 글" if name == "judge-spec" else None
        r = subprocess.run([WRAPPER_REAL, "--tag", "wiring/" + name] + shape, input=stdin, capture_output=True, text=True, env=env, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        got = read(self.argv).split("\n")[:-1]
        return shape, got

    def test_each_shape_order_preserved(self):
        for name in self.SHAPES:
            with self.subTest(name):
                shape, got = self.run_shape(name)
                self.assertEqual(self.strip(got), self.strip(shape), "%s: 래퍼를 지난 뒤 인자 순서가 원본과 다르다" % name)

    def test_caller_flags_stay_in_place(self):
        for name in ("judge-items", "judge-spec", "judge-vlm", "check-face-judge"):
            with self.subTest(name):
                shape, got = self.run_shape(name)
                i = shape.index("--output-format")
                self.assertEqual(got.index("--output-format"), i, "%s: --output-format 이 제자리가 아니다" % name)
                self.assertEqual(got[i + 1], "stream-json")
                if "--no-session-persistence" in shape:
                    self.assertEqual(got.index("--no-session-persistence"), shape.index("--no-session-persistence"))


if __name__ == "__main__":
    unittest.main()
