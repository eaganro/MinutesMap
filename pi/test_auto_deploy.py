"""Exercise the timer against local Git history, with no network or service changes."""

import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest


def git(repo, *args):
    return subprocess.check_output(["git", "-C", repo, *args], text=True).strip()


def commit(repo, path):
    file = repo / path
    file.parent.mkdir(parents=True, exist_ok=True)
    with file.open("a") as stream:
        stream.write("# change\n")
    git(repo, "add", ".")
    git(repo, "commit", "-qm", path)
    return git(repo, "rev-parse", "HEAD")


def stub(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\nset -eu\n" + body + "\n")
    path.chmod(0o755)


@pytest.fixture
def remote(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("PATH", f"{tmp_path}/bin:{os.environ['PATH']}")
    repo = tmp_path / "origin"
    repo.mkdir()
    git(repo, "init", "-q", "-b", "main")
    git(repo, "config", "user.email", "test@example.org")
    git(repo, "config", "user.name", "Test")
    (repo / "pi").mkdir()
    for script in ("auto_deploy.sh", "deploy.sh"):
        shutil.copy(Path(__file__).with_name(script), repo / "pi")
    base = commit(repo, "pi/run_poller.py")
    git(tmp_path, "clone", "-q", str(repo), "MinutesMap")

    dest = tmp_path / "minutesmap-poller"
    stub(dest / ".venv/bin/pip", "exit 0")
    (dest / "DEPLOYED").write_text(base)
    stub(tmp_path / "bin/rsync", "exit 0")
    stub(tmp_path / "bin/systemctl", 'echo "$@" >> "$HOME/service"')
    stub(tmp_path / "bin/curl", 'cat "$HOME/runs"')
    return repo


def run(head, workflow="jobs-pi", conclusion="success"):
    return {
        "path": f".github/workflows/{workflow}.yml",
        "head_sha": head,
        "status": "completed" if conclusion else "in_progress",
        "conclusion": conclusion,
    }


def tick(remote, *runs, deployed=None):
    home = remote.parent
    (home / "runs").write_text(json.dumps({"workflow_runs": runs}))
    marker = home / "minutesmap-poller/DEPLOYED"
    before = marker.read_text()
    subprocess.run(["bash", home / "MinutesMap/pi/auto_deploy.sh"], check=True)
    if deployed:
        assert marker.read_text().split()[0] == deployed
        assert "try-restart minutesmap-poller" in (home / "service").read_text()
    else:
        assert marker.read_text() == before
        assert not (home / "service").exists()


def test_pi_change_waits_for_its_own_tests_and_accepts_batched_push(remote):
    old = git(remote, "rev-parse", "HEAD")
    commit(remote, "pi/run_poller.py")
    push = commit(remote, "README.md")
    tick(remote, run(old), run(push, "infra"))
    tick(remote, run(push, conclusion=None))
    tick(remote, run(push), deployed=push)


def test_separate_pushes_need_their_respective_checks(remote):
    poller = commit(remote, "functions/nba-game-poller/example.py")
    pi = commit(remote, "pi/auto_deploy.sh")
    tick(remote, run(poller, "infra"), run(poller))
    tick(remote, run(pi))
    tick(remote, run(pi), run(poller, "infra"), deployed=pi)


def test_failed_backend_blocks_deploy_until_new_commit_passes(remote):
    poller = commit(remote, "functions/nba-game-poller/example.py")
    tick(remote, run(poller), run(poller, "infra", "failure"))
    fixed = commit(remote, "functions/nba-game-poller/example.py")
    tick(remote, run(fixed), run(fixed, "infra"), deployed=fixed)


def test_failed_tests_back_off_then_accept_a_successful_rerun(remote):
    head = commit(remote, "pi/deploy.sh")
    tick(remote, run(head, conclusion="failure"))
    tick(remote, run(head))
    os.utime(remote.parent / "minutesmap-poller/.autodeploy-ci-failed", (0, 0))
    tick(remote, run(head), deployed=head)


def test_jobs_only_change_does_not_restart_poller(remote):
    head = commit(remote, "jobs/example.py")
    tick(remote, run(head))


def test_ci_outage_blocks_deploy(remote):
    commit(remote, "pi/run_poller.py")
    stub(remote.parent / "bin/curl", "exit 22")
    tick(remote)


def test_new_push_during_ci_lookup_waits_for_next_tick(remote):
    checked = commit(remote, "pi/run_poller.py")
    stub(remote.parent / "bin/curl", '''
        git -C "$HOME/origin" commit -qm "new push" --allow-empty
        cat "$HOME/runs"
    ''')
    tick(remote, run(checked), deployed=checked)
    assert git(remote, "rev-parse", "HEAD") != checked
