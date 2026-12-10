# Turning on learn.guidingstarszm.com

The mentee/mentor portal moves to `learn.guidingstarszm.com`. The public site and
the admin dashboard stay on `www.guidingstarszm.com`. Both run from the same
Express app, the same build and the same database.

**The code changes nothing until you switch it on.** The split is controlled by two
settings on the server, `PORTAL_URL` (backend) and `VITE_PORTAL_URL` (frontend).
While they are empty, the site behaves exactly as it does today. So you can deploy
the code first and turn the split on later.

Do the steps below **in order**. Steps 1–4 prepare the subdomain; step 5 switches it on.

---

## 1. DNS record

At your domain registrar, add:

| Type | Host | Value | TTL |
|---|---|---|---|
| A | `learn` | `162.0.225.181` | Automatic / 300 |

(`162.0.225.181` is the address `www` uses. Confirm it is the VPS with `curl -4 ifconfig.me` on the server.)

Wait until it resolves. From any computer:

```bash
nslookup learn.guidingstarszm.com
# Expect: Address: 162.0.225.181
```

## 2. Let Nginx answer for learn on port 80

The certificate has to exist before Nginx can load the HTTPS block, so start with
a temporary HTTP-only block:

```bash
sudo tee /etc/nginx/sites-available/learn-bootstrap > /dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name learn.guidingstarszm.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 404; }
}
EOF
sudo ln -s /etc/nginx/sites-available/learn-bootstrap /etc/nginx/sites-enabled/
sudo mkdir -p /var/www/certbot
sudo nginx -t && sudo systemctl reload nginx
```

## 3. SSL certificate

```bash
sudo certbot certonly --webroot -w /var/www/certbot -d learn.guidingstarszm.com   --deploy-hook "systemctl reload nginx"
# Expect: "Successfully received certificate" and a path under
# /etc/letsencrypt/live/learn.guidingstarszm.com/
```

Renewal is automatic. The `--deploy-hook` makes Nginx reload after each renewal, so it
starts using the new certificate (without it, Nginx could keep serving the old one until it expires).
Check that renewal will work:

```bash
sudo certbot renew --dry-run --cert-name learn.guidingstarszm.com
```

## 4. Install the full Nginx config

Deploy the latest code first, so the repo copy of the config includes the learn blocks.
With the split still off, this deploy changes nothing visible:

```bash
bash /var/www/guidingstarszm/deploy.sh
cd /var/www/guidingstarszm
sudo rm /etc/nginx/sites-enabled/learn-bootstrap /etc/nginx/sites-available/learn-bootstrap
sudo cp /etc/nginx/sites-available/guidingstarszm /etc/nginx/sites-available/guidingstarszm.bak
sudo cp nginx/guidingstarszm.conf /etc/nginx/sites-available/guidingstarszm
sudo nginx -t && sudo systemctl reload nginx
```

If `nginx -t` fails, restore the backup (`sudo cp ...guidingstarszm.bak ...guidingstarszm`) and reload.

At this point `https://learn.guidingstarszm.com` already works, but it shows the same site as www,
because the split is still off.

## 5. Switch the split on

Backend: edit `/var/www/guidingstarszm/backend/.env` and make sure these lines are present:

```
SITE_URL=https://www.guidingstarszm.com
PORTAL_URL=https://learn.guidingstarszm.com
```

Frontend: create `/var/www/guidingstarszm/frontend/.env.production.local` (git ignores this file):

```
VITE_SITE_URL=https://www.guidingstarszm.com
VITE_PORTAL_URL=https://learn.guidingstarszm.com
```

Then deploy (this rebuilds the frontend with the new settings and restarts the app):

```bash
bash /var/www/guidingstarszm/deploy.sh
```

## 6. Check it

```bash
curl -sI https://www.guidingstarszm.com/mentee/login | grep -i -E "^HTTP|^location"
# Expect: 301, location: https://learn.guidingstarszm.com/mentee/login

curl -sI https://learn.guidingstarszm.com/about | grep -i -E "^HTTP|^location"
# Expect: 301, location: https://www.guidingstarszm.com/about

curl -s https://learn.guidingstarszm.com/robots.txt
# Expect: User-agent: *  /  Disallow: /
```

In a browser:

- [ ] `https://learn.guidingstarszm.com` shows the "I'm a mentee / I'm a mentor" page, and both cards open the right login.
- [ ] Sign in as a mentor and as a mentee. Dashboards and messages work. Logging out works.
- [ ] Footer "Mentor Login" / "Mentee Login" on www go to learn.
- [ ] Admin login (`www.guidingstarszm.com/login`) and the admin dashboard still work on www.
- [ ] "Forgot password" as a mentor: the email link opens on **learn**. As an admin: it opens on **www**.
- [ ] Approving a mentor application: the email's login link points at learn.

Note: anyone already signed in to the portal on www has to sign in once more on learn.

## Undo (turn the split off)

1. Remove `PORTAL_URL` from `backend/.env` (or leave it empty).
2. Delete `frontend/.env.production.local`.
3. `bash /var/www/guidingstarszm/deploy.sh`

Everything works on www again. Browsers that remembered a redirect to learn still work,
because while the split is off, learn shows every page too. Keep the Nginx blocks and the certificate.
