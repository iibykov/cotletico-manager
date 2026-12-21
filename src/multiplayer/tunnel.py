"""Opt-in temporary HTTPS transport to a guest-only loopback listener."""

import atexit
import os
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path

from src.multiplayer.lan import GuestServer


class Tunnel:
    def __init__(self):
        self.server = GuestServer()
        self.process = None
        self.url = ""
        atexit.register(self.stop)

    def alive(self):
        return bool(
            self.url
            and (self.process is None or self.process.poll() is None)
            and self.server.listener
            and not self.server.listener.should_exit
        )

    def stop(self):
        self.server.stop()
        proc, self.process = self.process, None
        self.url = ""
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()

    def start(self, guest, cleanup):
        if self.alive():
            return self.url
        self.stop()
        # A user-managed HTTPS reverse proxy may point to a dedicated loopback
        # port. Never point it to the private single-player or host API.
        configured = os.environ.get("COTLETICO_PUBLIC_URL", "").rstrip("/")
        if configured:
            port = os.environ.get("COTLETICO_GUEST_PORT", "8823")
            if (
                not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?", configured)
                or not port.isdecimal()
                or len(port) > 5
                or not 1024 <= int(port) <= 65535
            ):
                raise ValueError(
                    "Проверьте HTTPS-адрес COTLETICO_PUBLIC_URL и порт COTLETICO_GUEST_PORT"
                )
            self.server.start(guest, cleanup, loopback=True, port=int(port))
            self.url = configured
            return self.url
        executable = shutil.which("cloudflared") or str(Path(sys.executable).parent / "cloudflared")
        if not os.access(executable, os.X_OK):
            raise ValueError(
                "Для игры через интернет установите cloudflared. На macOS выполните brew install cloudflared и перезапустите игру."
            )
        address = self.server.start(guest, cleanup, loopback=True)
        try:
            proc = self.process = subprocess.Popen(
                [executable, "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", address],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                stdin=subprocess.DEVNULL,
                env={
                    k: v
                    for k, v in os.environ.items()
                    if not k.startswith(("TUNNEL_", "CLOUDFLARE_"))
                },
            )
        except OSError:
            self.stop()
            raise ValueError("Не удалось запустить cloudflared") from None
        ready = threading.Event()
        found = []

        def read():
            with proc.stdout:
                for line in proc.stdout:
                    match = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com\b", line)
                    if match:
                        found.append(match[0])
                    if "Registered tunnel connection" in line and found:
                        ready.set()
            ready.set()

        threading.Thread(target=read, daemon=True).start()
        if not ready.wait(32) or not found or proc.poll() is not None:
            self.stop()
            raise ValueError(
                "Нет соединения с Cloudflare. Проверьте интернет и доступность исходящего порта 7844."
            )
        self.url = found[0]
        return self.url
