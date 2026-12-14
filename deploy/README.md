# Deploying the website

The website is static files: `web/dist`, built by Vite. `.github/workflows/deploy-site.yml` builds it on
every push to main that changes `web/` and sends it to the server over SSH. nginx serves it from
`/var/www/problemsoflife.xyz/current`.
The build also reads `problems/` and `data/clean/`, but a change there alone does not redeploy: it
goes out with the next change under `web/`, or with a manual run (Actions → Deploy site → Run workflow).

The API is not deployed from here. It is `tinyhumansai/pol-golang-backend`, which deploys on its own;
nginx sends `/api/` on problemsoflife.xyz, and all of api.problemsoflife.xyz, to it.

## On the server

| What | Where |
|---|---|
| The forced command of the deploy key | `~teeny/problems-of-life-site-deploy.sh`, a copy of `deploy/deploy-site.sh` |
| The key, in `~teeny/.ssh/authorized_keys` | `command="/home/teeny/problems-of-life-site-deploy.sh",restrict ssh-ed25519 … problems-of-life-site-deploy` |
| Releases, the last five | `/var/www/problemsoflife.xyz/releases/<UTC time>/`, owned by teeny |
| What nginx serves | `/var/www/problemsoflife.xyz/current`, a link to one release |
| The nginx rules | `/etc/nginx/snippets/pol-site.conf`, a copy of `deploy/nginx-site.conf` |

## Repository secrets

- `DEPLOY_SSH_KEY`: the private half of the deploy key.
- `DEPLOY_KNOWN_HOSTS`: the server's host key line.
- `DEPLOY_TARGET`: `teeny@<host>`.

Without them the deploy job says so and succeeds without deploying.

## Roll back

As teeny, point `current` at an earlier release:
`ln -sfn /var/www/problemsoflife.xyz/releases/<older> /var/www/problemsoflife.xyz/current`.
The next push to main deploys again.
