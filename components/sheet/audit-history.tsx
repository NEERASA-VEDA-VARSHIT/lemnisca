import type { AuditLogRow, Profile } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function describeAuditOp(row: AuditLogRow): "INSERT" | "UPDATE" | "DELETE" {
  if (!row.old && row.new) return "INSERT";
  if (row.old && !row.new) return "DELETE";
  return "UPDATE";
}

function summarizeChange(row: AuditLogRow): string {
  const op = describeAuditOp(row);
  if (op === "INSERT" && row.new) {
    const keys = Object.keys(row.new).filter(
      (k) => !["id", "created_at", "created_by", "extra"].includes(k)
    );
    return keys
      .slice(0, 5)
      .map((k) => `${k}=${JSON.stringify(row.new?.[k])}`)
      .join(", ");
  }
  if (op === "DELETE" && row.old) {
    return `removed ${row.table_name ?? "record"}`;
  }
  if (row.old && row.new) {
    const changed = Object.keys(row.new).filter(
      (k) => JSON.stringify(row.old?.[k]) !== JSON.stringify(row.new?.[k])
    );
    if (changed.length === 0) return "no field diff";
    return changed
      .map(
        (k) =>
          `${k}: ${JSON.stringify(row.old?.[k])} -> ${JSON.stringify(row.new?.[k])}`
      )
      .join("; ");
  }
  return "—";
}

export function AuditHistory({
  logs,
  profiles,
}: {
  logs: AuditLogRow[];
  profiles: Profile[];
}) {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit history ({logs.length})</CardTitle>
        <CardDescription>
          Read-only log recorded automatically by database triggers. Visible to all signed-in lab members.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No audit events recorded for this experiment yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time (IST)</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Table</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((row) => {
                const actor = row.user_id ? profileMap.get(row.user_id) : null;
                const op = describeAuditOp(row);
                return (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-xs">
                      {formatIst(row.at)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {actor?.name ?? (row.user_id ? row.user_id.slice(0, 8) : "system")}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {row.table_name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{op}</Badge>
                    </TableCell>
                    <TableCell className="max-w-md truncate text-xs text-muted-foreground" title={summarizeChange(row)}>
                      {summarizeChange(row)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
