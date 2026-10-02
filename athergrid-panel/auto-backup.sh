#!/bin/bash
set -euo pipefail
TARGET_DIR=$(realpath "${1:-/home/Hiten/minecraft-server}")
BACKUP_DIR="$TARGET_DIR/backups"
mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/server_backup_$(date -u +%Y%m%dT%H%M%SZ)_$$.tar.gz"
TEMP_FILE="$BACKUP_FILE.part"
trap 'rm -f -- "$TEMP_FILE"' EXIT
echo "Creating full server backup for $TARGET_DIR"
tar -I 'gzip -1' -cf "$TEMP_FILE" --exclude=./backups --exclude=./logs --exclude='./.atherpanel-update-*' -C "$TARGET_DIR" .
tar -tzf "$TEMP_FILE" >/dev/null
chmod 600 "$TEMP_FILE"
mv -- "$TEMP_FILE" "$BACKUP_FILE"
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'server_backup_*.tar.gz' -o -name 'world_backup_*.tar.gz' \) -mtime +7 -delete
echo "Verified full server backup: $BACKUP_FILE"
