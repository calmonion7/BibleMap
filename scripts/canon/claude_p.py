"""claude -p 호출을 공용 래퍼(taebro-infra bin/claude-p)로 연결하는 조각.

래퍼를 거치면 호출마다 모델별 $·토큰과 그 순간의 계정 세션·주간 %가 ~/runtime/claude-usage/calls-YYYY-MM.jsonl 에 꼬리표와 함께 한 줄 남는다
(catalyst /usage 가 사용처별로 읽는다). 호출처는 인자를 그대로 두고 두 군데만 바꾼다:

    subprocess.run([claude_p.claude_bin(), "-p", prompt, ...], ..., env=claude_p.claude_env("biblemap/<파일 이름>"))

claude_bin() 해석 순서: 환경변수 CLAUDE_BIN(주면 그것이 이긴다 — 래퍼를 우회·테스트용) > 래퍼(실행 가능할 때) > claude.
래퍼가 없으면 원래 claude 로 돌아간다 — 기록 때문에 판정이 멈추면 안 된다.
환경: CLAUDE_P_WRAPPER(래퍼 경로, 기본 ~/runtime/taebro-infra/bin/claude-p)
"""
import os


def _wrapper():
    return os.environ.get("CLAUDE_P_WRAPPER") or os.path.expanduser("~/runtime/taebro-infra/bin/claude-p")


def claude_bin():
    explicit = os.environ.get("CLAUDE_BIN")
    if explicit:
        return explicit
    w = _wrapper()
    return w if os.access(w, os.X_OK) else "claude"


def claude_env(tag):
    """현재 환경에 꼬리표(CLAUDE_P_TAG)를 더한 사본 — os.environ 은 바꾸지 않는다."""
    return {**os.environ, "CLAUDE_P_TAG": tag}
