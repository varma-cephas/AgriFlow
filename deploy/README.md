# Deploying AgriFlow (EC2 + Docker)

The website and the API run on one EC2 server, behind **Caddy** (HTTPS with free Let's Encrypt
certificates): **https://agriflowapp.tech** is the website and **https://agriflowapp.tech/api** the API,
so there are no cross-site (CORS) calls. `https://108-132-188-156.sslip.io` is a backup address for the
same server. The database is **Amazon RDS for SQL Server**. Passwords and keys stay in AWS
(Parameter Store `/agriflow/prod/` and the Secrets Manager secret `agriflow/rds-master`); nothing
secret is in this repository or in the image.

| File | What it does |
|---|---|
| `../backend/Dockerfile` | Builds the API image and the website (also carries this folder and the website files to the server) |
| `compose.yaml` | Runs `api` and `caddy` on the server |
| `Caddyfile` | HTTPS for `SITE_DOMAIN` (+ `www` redirect) and `API_DOMAIN`: `/api` and `/health` go to the API, everything else is the website |
| `deploy.conf` | Region, domains, RDS address, secret names (no secrets) |
| `render-env.py` | Builds `/opt/agriflow/app.env` (root only) from Parameter Store and Secrets Manager |
| `deploy.sh` | Copies the website files, starts or updates the containers and waits until `/health` answers |
| `../.github/workflows/deploy.yml` | Builds the image, pushes it to ECR and runs the deploy on the server |

## How a deploy happens

1. Something is merged or pushed to **`main`**.
2. **AgriFlow CI** runs (build, all tests, lint). If it fails, nothing is deployed.
3. **Deploy backend** signs in to AWS with OIDC (no stored AWS keys), builds the image, pushes it
   to ECR as `agriflow-api:<commit>`, and tells the server (through SSM) to pull it and run `deploy.sh`.
4. The workflow checks `https://<API_DOMAIN>/health` (must pass) and the website on `https://<SITE_DOMAIN>` (warning only).

A deploy can also be started by hand: **Actions → Deploy backend → Run workflow** (branch `main`).
The AWS role only trusts `main`, so other branches can't deploy.

## One-time setup

1. **Repository variables** (repo admin): *Settings → Secrets and variables → Actions → Variables*:
   `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `ECR_REPOSITORY`, `EC2_INSTANCE_ID`.
2. **DNS** at the domain registrar: A records for `@` and `www` pointing to the Elastic IP `108.132.188.156`.
3. **First deploy**: merge to `main` (or run the workflow by hand).
4. **Uploaded documents (S3)** – land titles, ID photos and RDB certificates:
   - Create a private bucket (e.g. `agriflow-prod-documents`) in the same region: *Block all public access* on,
     default encryption on, versioning on (so a deleted file can be recovered).
   - Give the EC2 instance role `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `arn:aws:s3:::<bucket>/*`.
   - The API runs in Docker, so the instance metadata hop limit must be 2 for it to reach the role's credentials:
     `aws ec2 modify-instance-metadata-options --instance-id <id> --http-put-response-hop-limit 2 --http-endpoint enabled`.
   - Add to Parameter Store under `/agriflow/prod/`: `FileStorage__Provider` = `S3`, `FileStorage__S3Bucket` = the
     bucket name, `FileStorage__S3Region` = the region. Then deploy (render-env.py picks them up).

## Everyday tasks (on the server, after `aws ssm start-session …` and `sudo -i`)

| Task | Command |
|---|---|
| See the API log | `docker compose -p agriflow -f /opt/agriflow/current/compose.yaml --env-file /opt/agriflow/compose.env logs -f api` |
| Restart | `docker compose -p agriflow -f /opt/agriflow/current/compose.yaml --env-file /opt/agriflow/compose.env restart api` |
| Images deployed so far | `cat /opt/agriflow/deployed-images.log` |
| Roll back to an earlier image | Run the workflow's server steps with the older image: `docker pull <image>`, unpack `/deploy` into `/opt/agriflow/current` (see `deploy.yml`), then `bash /opt/agriflow/current/deploy.sh <image>` |

## Important

- **`/opt/agriflow/keys` must never be deleted.** It holds the Data Protection keys that encrypt
  National IDs and authenticator secrets. Without them, every user has to set up MFA again and
  stored National IDs can't be read.
- **Uploaded documents** live in the S3 bucket, not on the server. Without the `FileStorage__*` settings the API
  falls back to a folder inside the container, which is lost on every deploy.
- **Database:** `AgriFlowDb` on RDS was created once with `backend/docs/agriFlow_schema.sql`, the `docs/sql/0xx`
  scripts and `seed.sql`. Automatic backups are on (1 day); take a manual snapshot before risky changes.
- **Changing the domain:** point the new name at the Elastic IP (A records for `@` and `www`), change
  `SITE_DOMAIN` in `deploy.conf` and deploy. The website calls `/api` on its own address, so nothing else changes.
