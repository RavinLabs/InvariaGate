import { useEffect, useState } from "react";
import { CheckCircle2, Cloud, CloudUpload, HardDrive, Save } from "lucide-react";
import { api, type CloudStorageConfigMasked } from "../api";

interface Props {
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

export function CloudStoragePanel({ onToast }: Props) {
  const [cfg, setCfg] = useState<CloudStorageConfigMasked | null>(null);
  const [s3Endpoint, setS3Endpoint] = useState("");
  const [s3Region, setS3Region] = useState("us-east-1");
  const [s3Bucket, setS3Bucket] = useState("");
  const [s3Key, setS3Key] = useState("");
  const [s3Secret, setS3Secret] = useState("");
  const [gdClientId, setGdClientId] = useState("");
  const [gdFolderId, setGdFolderId] = useState("");
  const [gdToken, setGdToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"s3" | "gdrive" | null>(null);

  const load = async () => {
    try {
      const data = await api.getCloudStorageConfig();
      setCfg(data);
      setS3Endpoint(data.s3_endpoint || "");
      setS3Region(data.s3_region || "us-east-1");
      setS3Bucket(data.s3_bucket || "");
      setGdClientId(data.gdrive_client_id || "");
      setGdFolderId(data.gdrive_folder_id || "");
    } catch (e) {
      onToast("error", "Failed to load cloud storage config", String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const next = await api.saveCloudStorageConfig({
        s3_endpoint: s3Endpoint,
        s3_region: s3Region,
        s3_bucket: s3Bucket,
        s3_access_key_id: s3Key || null,
        s3_secret_access_key: s3Secret || null,
        gdrive_client_id: gdClientId,
        gdrive_folder_id: gdFolderId,
        gdrive_access_token: gdToken || null
      });
      setCfg(next);
      setS3Key("");
      setS3Secret("");
      setGdToken("");
      onToast("success", "Cloud storage credentials saved locally");
    } catch (e) {
      onToast("error", "Save failed", String(e));
    } finally {
      setSaving(false);
    }
  };

  const testUpload = async (provider: "s3" | "gdrive") => {
    setUploading(provider);
    try {
      const payload = JSON.stringify(
        {
          service: "invariagate",
          event: "cloud_connectivity_test",
          timestamp_utc: new Date().toISOString()
        },
        null,
        2
      );
      const res = await api.uploadCloudArtifact({
        provider,
        filename: `invariagate-test-${Date.now()}.json`,
        content: payload,
        content_type: "application/json"
      });
      onToast(
        res.ok ? "success" : "error",
        res.ok ? `Uploaded to ${provider.toUpperCase()}` : `${provider.toUpperCase()} upload failed`,
        `${res.message} · #${res.sha256.slice(0, 8)}`
      );
    } catch (e) {
      onToast("error", "Upload error", String(e));
    } finally {
      setUploading(null);
    }
  };

  const Badge = ({ ok, label }: { ok?: boolean; label?: string }) =>
    ok ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-verified/40 bg-verified/15 px-2 py-0.5 font-mono text-[10px] text-verified">
        <CheckCircle2 className="h-3 w-3" /> {label || "Configured"}
      </span>
    ) : (
      <span className="rounded-full border border-subtle bg-canvas/50 px-2 py-0.5 font-mono text-[10px] text-muted">
        Not set
      </span>
    );

  return (
    <div className="mt-5 space-y-3 rounded-2xl border border-subtle/80 bg-panel/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Cloud className="h-4 w-4 text-sky-400" /> Cloud Export Connectors (S3 / R2 / Google Drive)
          </div>
          <div className="text-[11px] text-muted">
            Bring your own company credentials (pure-Rust AWS SigV4 + Drive v3 multipart). Saved locally in <code className="font-mono">cloud_storage.json</code>.
          </div>
        </div>
        <button
          onClick={() => void save()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save Cloud"}
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* AWS S3 / R2 / MinIO */}
        <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
              <HardDrive className="h-3.5 w-3.5" /> AWS S3 / Cloudflare R2 / MinIO
            </span>
            <Badge
              ok={Boolean(cfg?.s3_bucket) && cfg?.s3_has_access_key && cfg?.s3_has_secret_key}
              label={cfg?.s3_access_key_hint}
            />
          </div>
          <input
            value={s3Bucket}
            onChange={(e) => setS3Bucket(e.target.value)}
            placeholder="Bucket name (e.g. invariagate-audit)"
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={s3Region}
              onChange={(e) => setS3Region(e.target.value)}
              placeholder="Region (us-east-1)"
              className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
            <input
              value={s3Endpoint}
              onChange={(e) => setS3Endpoint(e.target.value)}
              placeholder="Custom endpoint (optional)"
              className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              value={s3Key}
              onChange={(e) => setS3Key(e.target.value)}
              placeholder={cfg?.s3_has_access_key ? "Keep Access Key" : "Access Key ID"}
              className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
            <input
              type="password"
              value={s3Secret}
              onChange={(e) => setS3Secret(e.target.value)}
              placeholder={cfg?.s3_has_secret_key ? "Keep Secret Key" : "Secret Access Key"}
              className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
          </div>
          <button
            onClick={() => void testUpload("s3")}
            disabled={uploading !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
          >
            <CloudUpload className="h-3 w-3" />
            {uploading === "s3" ? "Uploading..." : "Test S3 Upload"}
          </button>
        </div>

        {/* Google Drive v3 */}
        <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-400">
              <Cloud className="h-3.5 w-3.5" /> Google Drive (API v3)
            </span>
            <Badge ok={cfg?.gdrive_has_token} label={cfg?.gdrive_token_hint} />
          </div>
          <input
            value={gdClientId}
            onChange={(e) => setGdClientId(e.target.value)}
            placeholder="OAuth Client ID (optional reference)"
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            value={gdFolderId}
            onChange={(e) => setGdFolderId(e.target.value)}
            placeholder="Target Folder ID (optional)"
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            type="password"
            value={gdToken}
            onChange={(e) => setGdToken(e.target.value)}
            placeholder={cfg?.gdrive_has_token ? "Leave blank to keep token" : "OAuth Access Token (ya29....)"}
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <button
            onClick={() => void testUpload("gdrive")}
            disabled={uploading !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
          >
            <CloudUpload className="h-3 w-3" />
            {uploading === "gdrive" ? "Uploading..." : "Test Drive Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
