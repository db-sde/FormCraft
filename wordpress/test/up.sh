#!/usr/bin/env bash
# A throwaway WordPress for testing the plugin: http://localhost:8088.
# Usage: wordpress/test/up.sh <admin-password-file>   (down: wordpress/test/down.sh)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
plugin="$(cd "$here/../haikuform" && pwd)"
pass_file="$1"
docker network inspect hkwp >/dev/null 2>&1 || docker network create hkwp >/dev/null
docker run -d --name hkwp-db --network hkwp -e MARIADB_DATABASE=wp -e MARIADB_USER=wp \
  -e MARIADB_PASSWORD=wp -e MARIADB_RANDOM_ROOT_PASSWORD=1 mariadb:11 >/dev/null
docker run -d --name hkwp --network hkwp -p 8088:80 \
  -e WORDPRESS_DB_HOST=hkwp-db -e WORDPRESS_DB_USER=wp -e WORDPRESS_DB_PASSWORD=wp -e WORDPRESS_DB_NAME=wp \
  --add-host host.docker.internal:host-gateway \
  -v "$plugin":/var/www/html/wp-content/plugins/haikuform:ro \
  -v "$here/mu-plugins":/var/www/html/wp-content/mu-plugins:ro \
  wordpress:latest >/dev/null
wp() {
  docker run --rm -i --network hkwp --volumes-from hkwp --user 33:33 -e HOME=/tmp \
    -e WORDPRESS_DB_HOST=hkwp-db -e WORDPRESS_DB_USER=wp -e WORDPRESS_DB_PASSWORD=wp -e WORDPRESS_DB_NAME=wp \
    wordpress:cli wp "$@"
}
for i in $(seq 1 60); do
  if wp db check >/dev/null 2>&1 && docker exec hkwp test -f /var/www/html/wp-config.php; then break; fi
  sleep 2
done
wp core install --url=http://localhost:8088 --title="Kiran Realty" --admin_user=admin \
  --admin_password="$(cat "$pass_file")" --admin_email=admin@example.test --skip-email >/dev/null
wp rewrite structure '/%postname%/' >/dev/null
wp plugin activate haikuform >/dev/null
echo "WordPress ready at http://localhost:8088"
