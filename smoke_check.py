"""Дымовая проверка портала «Контур» на временной базе.

Запуск: python smoke_check.py
Скрипт не трогает runtime/, не требует пароля владельца и не печатает секреты.
Проверяет запуск сервера, вход, создание заявки, разграничение доступа,
ответ оператора, смену статусов, переписку и выход.
"""
import http.client
import json
import secrets
import tempfile
import threading
from pathlib import Path

from server import PortalServer, initialize

ROOT = Path(__file__).resolve().parent


def main():
    with tempfile.TemporaryDirectory() as tmp:
        db = Path(tmp) / "portal.sqlite3"
        password = secrets.token_urlsafe(18)
        initialize(db, password)
        server = PortalServer(("127.0.0.1", 0), db, ROOT / "web")
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            def call(path, body=None, cookie=None):
                headers = {"Host": server.authority}
                payload = None
                method = "GET"
                if body is not None:
                    method = "POST"
                    headers["Origin"] = server.origin
                    headers["Content-Type"] = "application/json"
                    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
                if cookie:
                    headers["Cookie"] = cookie
                client = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=10)
                client.request(method, path, body=payload, headers=headers)
                response = client.getresponse()
                raw = response.read()
                response_headers = dict(response.getheaders())
                status = response.status
                client.close()
                content_type = response_headers.get("Content-Type", "")
                data = json.loads(raw) if content_type.startswith("application/json") else raw.decode("utf-8")
                return status, data, response_headers

            def check(label, condition):
                if not condition:
                    raise AssertionError(label)
                print("OK  " + label)

            def login(name):
                status, _, headers = call("/api/login", {"login": name, "password": password})
                set_cookie = headers.get("Set-Cookie", "")
                check(f"вход {name}: HTTP {status}", status == 200 and "HttpOnly" in set_cookie and "SameSite=Strict" in set_cookie)
                return set_cookie.split(";")[0]

            status, data, _ = call("/api/health")
            check("health: local-training", status == 200 and data.get("mode") == "local-training")

            status, page, _ = call("/")
            check("главная страница отдаётся", status == 200 and "Контур" in page)
            for path in ["/app.js", "/style.css", "/operator"]:
                status, _, _ = call(path)
                check(f"файл {path}: HTTP {status}", status == 200)

            status, _, _ = call("/api/requests")
            check("без входа заявки недоступны (401)", status == 401)

            client_a = login("client-a")
            title = "Лендинг для мастерской «Линия»"
            body = "Нужна страница с примерами работ и формой заявки. Все данные вымышленные"
            status, data, _ = call("/api/requests", {"title": title, "body": body}, client_a)
            rid = data.get("id")
            check(f"заявка создана, номер #{rid}", status == 201 and isinstance(rid, int))

            status, data, _ = call(f"/api/requests/{rid}", cookie=client_a)
            check("заявка читается владельцем", status == 200 and data["request"]["title"] == title and data["request"]["status"] == "new")

            client_b = login("client-b")
            status, list_b, _ = call("/api/requests", cookie=client_b)
            check("client-b не видит заявку client-a в списке", status == 200 and rid not in [item["id"] for item in list_b["requests"]])
            status, detail_b, _ = call(f"/api/requests/{rid}", cookie=client_b)
            check("client-b получает 404 без данных по чужой заявке", status == 404 and set(detail_b) == {"error"})

            status, _, _ = call(f"/api/requests/{rid}/status", {"status": "in_progress"}, client_a)
            check("client-a не может менять статус (403)", status == 403)

            operator = login("operator")
            status, _, _ = call(f"/api/requests/{rid}/messages", {"text": "Да. Сначала подготовим структуру, затем оформление"}, operator)
            check("оператор ответил на заявку", status == 201)
            status, _, _ = call(f"/api/requests/{rid}/status", {"status": "in_progress"}, operator)
            check("статус → В работе", status == 200)
            status, _, _ = call(f"/api/requests/{rid}/status", {"status": "done"}, operator)
            check("статус → Готово", status == 200)

            status, data, _ = call(f"/api/requests/{rid}", cookie=client_a)
            history = [item["status"] for item in data.get("history", [])]
            check("клиент видит ответ, статус done и историю", status == 200 and data["request"]["status"] == "done" and len(data["messages"]) == 1 and history == ["new", "in_progress", "done"])

            status, _, _ = call(f"/api/requests/{rid}/messages", {"text": "Позднее сообщение"}, client_a)
            check("после done сообщение не принимается (409)", status == 409)

            status, _, _ = call("/api/logout", {}, client_a)
            check("выход выполнен", status == 200)
            status, _, _ = call("/api/me", cookie=client_a)
            check("после выхода старый сеанс отозван (401)", status == 401)

            print("ИТОГ: дымовая проверка пройдена.")
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == "__main__":
    main()
