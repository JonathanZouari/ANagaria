#!/bin/sh
# Writes the backend origin for this Railway environment into the static bundle.
set -eu
: "${API_URL:?API_URL must be set to the backend service URL}"
printf 'window.APP_CONFIG = { apiUrl: "%s" };\n' "$API_URL" > /usr/share/nginx/html/js/env.js
