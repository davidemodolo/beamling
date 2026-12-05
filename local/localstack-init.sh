#!/bin/sh
set -eu
# LocalStack keeps KMS in memory, so the key is recreated on every start. A fixed id and key
# material make it the same key each time: workspace keys wrapped before a restart still unwrap.
# Local only; these values protect nothing.
if ! awslocal kms describe-key --key-id alias/beamling-local >/dev/null 2>&1; then
  KEY_ID=$(awslocal kms create-key --description "Beamling local workspace keys" \
    --tags TagKey=_custom_id_,TagValue=00000000-0000-4000-8000-00000000beef \
      TagKey=_custom_key_material_,TagValue=YmVhbWxpbmctbG9jYWwta21zLWtleS0zMmJ5dGVzISE= \
    --query KeyMetadata.KeyId --output text)
  awslocal kms create-alias --alias-name alias/beamling-local --target-key-id "$KEY_ID"
fi
