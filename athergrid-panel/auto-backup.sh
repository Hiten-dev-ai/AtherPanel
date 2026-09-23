#!/bin/bash
TARGET_DIR="${1:-/home/Hiten/minecraft-server}"
BACKUP_DIR="$TARGET_DIR/backups"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/world_backup_$DATE.tar.gz"

mkdir -p "$BACKUP_DIR"
echo "[$(date)] Starting Minecraft world backup for $TARGET_DIR..."

TARGETS=()
for folder in world world_nether world_the_end plugins mods config; do
  if [ -d "$TARGET_DIR/$folder" ]; then
    TARGETS+=("$folder")
  fi
done

if [ ${#TARGETS[@]} -eq 0 ]; then
  tar -czf "$BACKUP_FILE" -C "$TARGET_DIR" server.properties 2>/dev/null || true
else
  tar -czf "$BACKUP_FILE" -C "$TARGET_DIR" "${TARGETS[@]}" 2>/dev/null || true
fi

# Prune backups older than 7 days
find "$BACKUP_DIR" -name "world_backup_*.tar.gz" -type f -mtime +7 -delete 2>/dev/null || true

echo "[$(date)] Backup completed: $BACKUP_FILE"
