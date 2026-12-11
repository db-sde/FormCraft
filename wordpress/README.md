# The Haikuform WordPress plugin

P1 spec 6. `haikuform/` is the plugin as it goes to WordPress.org;
`assets/` holds its WordPress.org banner and icons; `test/` starts a
throwaway WordPress for testing it. Decisions are in DECISIONS.md
("P1 features, spec 6").

## Test it

```bash
wordpress/test/up.sh /path/to/a-file-holding-an-admin-password
```

WordPress is then at http://localhost:8088 (user `admin`), with the
plugin mounted from `haikuform/` and pointed at the local Haikuform on
http://localhost:3007 (`test/mu-plugins/haikuform-test.php`, which also
logs every request the WordPress server makes). With the local app
running:

```bash
WP_ADMIN_PASSWORD_FILE=/path/to/that-file npx playwright test wordpress.spec.ts --project=chromium
```

The Elementor test runs only when Elementor is active there
(`wp plugin install elementor --activate`).

Plugin Check, on the test site:

```bash
docker run --rm --network hkwp --volumes-from hkwp --user 33:33 -e HOME=/tmp -e WORDPRESS_DB_HOST=hkwp-db -e WORDPRESS_DB_USER=wp -e WORDPRESS_DB_PASSWORD=wp -e WORDPRESS_DB_NAME=wp wordpress:cli wp plugin check haikuform
```

`wordpress/test/down.sh` removes the test site.

## Release

1. Set `HAIKUFORM_APP_URL` in `haikuform.php`, and the readme's terms
   and privacy links, to the final domain.
2. Run Plugin Check: no errors.
3. Take the screenshots on production (`assets/screenshot-1.png` …,
   in the readme's order).
4. Bump the version in `haikuform.php`, `blocks/form/block.json` and
   `readme.txt` ("Stable tag"), with a changelog line.
5. Push a `wordpress-vX.Y.Z` tag. The workflow deploys it to
   WordPress.org (needs the `SVN_USERNAME` and `SVN_PASSWORD` secrets).
