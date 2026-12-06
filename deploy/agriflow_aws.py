"""Shared helpers for the AgriFlow server scripts: settings, AWS calls and the database secret.
Values from AWS are never printed."""
import json
import os
import subprocess

DEPLOY_DIR = os.path.dirname(os.path.abspath(__file__))


def load_conf(path=None):
    """Reads deploy.conf (KEY=VALUE lines, # comments)."""
    conf = {}
    with open(path or os.path.join(DEPLOY_DIR, "deploy.conf"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            key, _, value = line.partition("=")
            conf[key.strip()] = value.strip()
    return conf


def aws(conf, *args):
    """Runs the AWS CLI (credentials come from the EC2 instance role) and returns the JSON result."""
    result = subprocess.run(
        ["aws", *args, "--region", conf["AWS_REGION"], "--output", "json"],
        check=False, capture_output=True, text=True)
    if result.returncode != 0:
        # The CLI's error text names the call and the reason, not the secret values
        raise SystemExit(f"aws {args[0]} {args[1]} failed: {result.stderr.strip()}")
    return json.loads(result.stdout)


def app_settings(conf):
    """All parameters under SSM_PATH, e.g. /agriflow/prod/Jwt__Key -> Jwt__Key."""
    path = conf["SSM_PATH"]
    params = aws(conf, "ssm", "get-parameters-by-path", "--path", path,
                 "--recursive", "--with-decryption")["Parameters"]
    return {p["Name"][len(path):]: p["Value"] for p in params}


def db_secret(conf):
    """The RDS master user name and password from Secrets Manager."""
    secret = json.loads(aws(conf, "secretsmanager", "get-secret-value",
                            "--secret-id", conf["DB_SECRET_ID"])["SecretString"])
    return secret["username"], secret["password"]


def quote(value):
    """Quotes a connection-string value so ; ' and " in passwords are safe."""
    return '"' + value.replace('"', '""') + '"'


def connection_string(conf, username, password, database=None):
    return (f"Server=tcp:{conf['DB_HOST']},{conf['DB_PORT']};"
            f"Database={database or conf['DB_NAME']};"
            f"User ID={quote(username)};Password={quote(password)};"
            "Encrypt=True;TrustServerCertificate=False;")
