"""Private address selection and lifecycle of the guest-only web server."""

import socket
import subprocess
import sys
import threading
from ipaddress import ip_address, ip_network

import uvicorn

networks = [ip_network(prefix) for prefix in ("192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12")]


def local_address():
    options = []
    if sys.platform == "darwin":
        for interface in ("en0", "en1"):
            options.append(
                subprocess.run(
                    ["/usr/sbin/ipconfig", "getifaddr", interface],
                    capture_output=True,
                    text=True,
                    timeout=2,
                ).stdout.strip()
            )
    try:
        options.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    for value in options:
        if value and any(ip_address(value) in net for net in networks):
            return value
    raise ValueError(
        "Нет адреса локальной сети. Подключитесь к Wi-Fi или выберите игру на одном компьютере."
    )


class GuestServer:
    """One listener shared by the rooms that opted into LAN access."""

    def __init__(self):
        self.listener = None
        self.address = ""

    def stop(self):
        if self.listener:
            self.listener.should_exit = True

    def start(self, guest, cleanup, loopback=False, port=0):
        if self.listener and not self.listener.should_exit:
            return self.address
        host = "127.0.0.1" if loopback else local_address()
        sock = socket.socket()
        try:
            if port:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((host, port))
            sock.listen()
        except OSError:
            sock.close()
            raise ValueError(
                "Не удалось открыть гостевой порт. Проверьте адрес и повторите попытку."
            ) from None
        self.address = f"http://{host}:{sock.getsockname()[1]}"
        self.listener = uvicorn.Server(
            uvicorn.Config(guest, log_level="warning", access_log=False, lifespan="off")
        )

        def serve(server):
            timer = threading.Event()

            def sweep():
                while not timer.wait(30):
                    cleanup()

            threading.Thread(target=sweep, daemon=True).start()
            try:
                server.run(sockets=[sock])
            finally:
                timer.set()
                sock.close()

        threading.Thread(target=serve, args=(self.listener,), daemon=True).start()
        return self.address
