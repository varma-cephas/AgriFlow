#!/usr/bin/env python3
"""Writes /opt/agriflow/app.env for the API container (run as root on the EC2 server).

Settings come from Parameter Store (SSM_PATH) and the database password from Secrets Manager.
The file is readable by root only and its values are never printed."""
import os
import sys

from agriflow_aws import app_settings, connection_string, db_secret, load_conf

REQUIRED = ["Jwt__Key", "Jwt__Issuer", "Jwt__Audience", "NationalId__HmacKey", "Cors__AllowedOrigins__0"]


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else "/opt/agriflow/app.env"
    conf = load_conf()

    settings = app_settings(conf)
    missing = [name for name in REQUIRED if not settings.get(name)]
    if missing:
        raise SystemExit(f"Missing in Parameter Store under {conf['SSM_PATH']}: {', '.join(missing)}")

    username, password = db_secret(conf)
    settings["ConnectionStrings__DefaultConnection"] = connection_string(conf, username, password)

    for name, value in settings.items():
        if "\n" in value or "\r" in value:
            raise SystemExit(f"{name} contains a line break, which the env file can't hold")

    # Write to a temporary file with mode 600, then swap it in
    tmp = target + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        for name in sorted(settings):
            f.write(f"{name}={settings[name]}\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, target)
    print(f"Wrote {target} with {len(settings)} settings: {', '.join(sorted(settings))}")


if __name__ == "__main__":
    main()
