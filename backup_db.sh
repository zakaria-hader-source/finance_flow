#!/bin/bash
# Automated Daily PostgreSQL Backup Script (NFR-06: Reliability / Backup)
# Project: CIS382_Fall2026_Group20_Project (Finance Flow — AWS EC2 Operations)
# Usage: sudo crontab -e  ->  0 3 * * * /opt/finance_flow/backup_db.sh

set -e
BACKUP_DIR="/var/backups/financeflow"
mkdir -p "$BACKUP_DIR"
TIMESTAMP=$(date +"%Y-%m-%d_%H%M%S")
OUT_FILE="$BACKUP_DIR/financeflow_${TIMESTAMP}.sql.gz"

sudo -u postgres pg_dump financeflow | gzip > "$OUT_FILE"
# Retain the last 14 days of automated backups
find "$BACKUP_DIR" -name "financeflow_*.sql.gz" -mtime +14 -delete
echo "[backup_db.sh] Backup completed: $OUT_FILE"
