"""Запуск учебного портала «Контур» внутри контейнера.

Повторяет main() из server.py, но слушает 0.0.0.0 внутри контейнера,
чтобы опубликованный порт был доступен с компьютера. Адрес, проверки
Host/Origin и cookie остаются прежними: http://127.0.0.1:8775.
Сам server.py при этом не изменяется.
"""
import getpass
import hmac
import os
import sys
from pathlib import Path

from server import PortalServer, connect, initialize, migrate


def main():
    port = int(os.environ.get("PORT", "8775"))
    data_dir = Path(os.environ.get("DATA_DIR", "/data"))
    db = data_dir / "portal.sqlite3"
    web = Path(__file__).resolve().parent / "web"

    if not db.exists():
        print("Первый запуск. Создадим три вымышленных учебных входа: client-a, client-b, operator.")
        print("Придумайте отдельный учебный пароль от 10 символов для этих трёх входов.")
        print("Символы при вводе скрыты. Не используйте пароль от настоящих аккаунтов.")
        password = getpass.getpass("Учебный пароль: ")
        confirm = getpass.getpass("Повторите пароль: ")
        if not hmac.compare_digest(password.encode("utf-8"), confirm.encode("utf-8")):
            print("Пароли различаются. Перезапустите контейнер.", file=sys.stderr)
            return 2
        try:
            initialize(db, password)
        except ValueError as error:
            print(str(error), file=sys.stderr)
            return 2
        del password, confirm
    else:
        with connect(db) as con:
            migrate(con)

    server = PortalServer(("0.0.0.0", port), db, web)
    print(f"Учебный портал: {server.origin}")
    print(f"Готовое окно оператора: {server.origin}/operator")
    print("Только на этом компьютере. Остановка: Ctrl+C. Данные сохраняются в /data.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
