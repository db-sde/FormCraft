#!/usr/bin/env bash
# Removes the test WordPress (containers and network) made by up.sh.
docker rm -f hkwp hkwp-db >/dev/null 2>&1 || true
docker network rm hkwp >/dev/null 2>&1 || true
