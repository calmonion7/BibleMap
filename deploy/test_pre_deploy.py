"""deploy/pre-deploy.sh 가 무엇을 어떤 차례로 돌리는지 본다. npm 과 python3 과 check.sh 는 이름만 적는 가짜다.

사용: python3 deploy/test_pre_deploy.py
"""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "pre-deploy.sh"
INJECT = ["python3 inject_ko_names.py", "python3 inject_date_corrections.py"]
ALL = ["npm ci --silent", *INJECT, "check strict=1"]


class PreDeploy(unittest.TestCase):
    def setUp(self):
        self.top = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.top)
        self.home, self.repo, self.calls = self.top / "home", self.top / "repo", self.top / "calls"
        for d in ("home/runtime/biblemap/dev", "bin", "repo/deploy", "repo/frontend", "repo/scripts"):
            (self.top / d).mkdir(parents=True)
        (self.home / "runtime/biblemap/dev/.env").write_text("NEO4J_BOLT_PORT=1\n")
        for name in ("npm", "python3"):
            p = self.top / "bin" / name
            p.write_text(f'#!/bin/bash\necho "{name} ${{1##*/}}${{2:+ $2}}" >> "{self.calls}"\n[ "${{1##*/}}" != "$FAIL" ]\n')
            p.chmod(0o755)
        shutil.copy(SCRIPT, self.repo / "deploy")
        (self.repo / "scripts/check.sh").write_text(f'echo "check strict=$CHECK_STRICT" >> "{self.calls}"\n')
        self.git("init", "-q")
        self.commit("처음")

    def git(self, *a):
        return subprocess.run(["git", "-C", self.repo, "-c", "user.name=t", "-c", "user.email=t@t", *a], check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, text):
        (self.repo / "a.txt").write_text(text)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", text)

    def passed(self, name):
        d = self.home / "runtime/catalyst/pipeline/passed/biblemap"
        d.mkdir(parents=True, exist_ok=True)
        (d / name).touch()

    def deploy(self, fail=""):
        self.calls.write_text("")
        r = subprocess.run(["/bin/bash", self.repo / "deploy/pre-deploy.sh", "dev"], capture_output=True, text=True, env={"HOME": str(self.home), "PATH": f"{self.top}/bin:{os.environ['PATH']}", "FAIL": fail})
        return r.returncode, self.calls.read_text().splitlines()

    def test_사람이_올리면_모두_돈다(self):
        self.assertEqual(self.deploy(), (0, ALL))

    def test_통과한_내용이면_자료를_넣고_연대만_확인한다(self):
        self.passed(self.git("rev-parse", "HEAD^{tree}"))
        self.assertEqual(self.deploy(), (0, [*INJECT, "python3 validate_event_chronology.py"]))
        self.assertNotEqual(self.deploy("validate_event_chronology.py")[0], 0)

    def test_머지_커밋이어도_내용이_같으면_통과한_것이다(self):
        self.passed(self.git("rev-parse", "HEAD^{tree}"))
        self.git("commit", "-q", "--allow-empty", "-m", "Merge")
        self.assertEqual(self.deploy()[1][0], INJECT[0])

    def test_한_글자라도_바뀌거나_커밋_번호로_적은_표시면_모두_돈다(self):
        self.passed(self.git("rev-parse", "HEAD^{tree}"))
        self.commit("바뀜 [catalyst passed]")
        self.passed(self.git("rev-parse", "HEAD"))
        self.assertEqual(self.deploy(), (0, ALL))


if __name__ == "__main__":
    unittest.main()
