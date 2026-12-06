#!/usr/bin/env python3
"""First-time database setup on RDS (run once, as root, on the EC2 server):

    sudo python3 /opt/agriflow/current/init-db.py

Creates DB_NAME, then runs agriFlow_schema.sql, the numbered scripts (002, 003, 004 …) in order and
seed.sql (test users, password Test@1234). It stops without changing anything if the database
already exists. sqlcmd runs in a temporary container; the connection is encrypted and the RDS
certificate is checked against the Amazon RDS certificate bundle.

    --trust-server-certificate   skip the certificate check (still encrypted). Only for a local test
                                 database, or as a fallback if the RDS certificate check fails."""
import glob
import os
import subprocess
import sys

from agriflow_aws import DEPLOY_DIR, db_secret, load_conf

# sqlcmd (ODBC Driver 18) from the SQL Server image; only the tool is used, no server is started
TOOLS_IMAGE = "mcr.microsoft.com/mssql/server:2022-latest"
SQLCMD = "/opt/mssql-tools18/bin/sqlcmd"
SQL_DIR = os.path.join(DEPLOY_DIR, "sql")
TRUST_SERVER_CERT = "--trust-server-certificate" in sys.argv[1:]


def sqlcmd(conf, username, password, database, *args):
    """Runs sqlcmd in a container. The password goes in through SQLCMDPASSWORD, never on the command line."""
    if TRUST_SERVER_CERT:
        certificate = []
        trust = ["-C"]
    else:
        # Replace the container's CA list with the RDS bundle, so -N (encrypt) also verifies the server
        certificate = ["-v", f"{os.path.join(DEPLOY_DIR, 'rds-ca.pem')}:/etc/ssl/certs/ca-certificates.crt:ro"]
        trust = []
    cmd = [
        "docker", "run", "--rm",
        "-e", "SQLCMDPASSWORD",
        *certificate,
        "-v", f"{SQL_DIR}:/sql:ro",
        "--entrypoint", SQLCMD, TOOLS_IMAGE,
        "-S", f"tcp:{conf['DB_HOST']},{conf['DB_PORT']}",
        "-U", username, "-d", database,
        "-N", "-I", "-b", *trust,   # encrypt, QUOTED_IDENTIFIER ON, stop on the first error
        *args,
    ]
    return subprocess.run(cmd, env={**os.environ, "SQLCMDPASSWORD": password},
                          capture_output=True, text=True)


def scripts():
    numbered = sorted(glob.glob(os.path.join(SQL_DIR, "0*.sql")))
    return ([os.path.join(SQL_DIR, "agriFlow_schema.sql")] + numbered
            + [os.path.join(SQL_DIR, "seed.sql")])


def main():
    conf = load_conf()
    name = conf["DB_NAME"]
    username, password = db_secret(conf)

    check = sqlcmd(conf, username, password, "master", "-h", "-1", "-W",
                   "-Q", f"SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'{name}') IS NULL THEN 'missing' ELSE 'exists' END;")
    if check.returncode != 0:
        sys.exit(f"Could not connect to the database server:\n{check.stdout}{check.stderr}")
    if "exists" in check.stdout:
        print(f"Database {name} already exists – nothing was changed.")
        return

    print(f"Creating database {name} …")
    created = sqlcmd(conf, username, password, "master", "-Q", f"CREATE DATABASE [{name}];")
    if created.returncode != 0:
        sys.exit(f"CREATE DATABASE failed:\n{created.stdout}{created.stderr}")

    for path in scripts():
        file = os.path.basename(path)
        print(f"Running {file} …")
        result = sqlcmd(conf, username, password, name, "-i", f"/sql/{file}")
        if result.returncode != 0:
            sys.exit(f"{file} failed (later scripts were not run):\n{result.stdout}{result.stderr}")

    print(f"Done. Database {name} is ready with the test users (password Test@1234).")


if __name__ == "__main__":
    main()
