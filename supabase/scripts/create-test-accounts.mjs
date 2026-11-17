import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "..", "..");
const envPath = path.join(repositoryRoot, ".env");

function parseEnv(contents) {
  const values = {};

  for (const line of contents.split(/\r?\n/u)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u);
    if (!match) {
      continue;
    }

    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/u, "");
    }

    values[match[1]] = value;
  }

  return values;
}

async function loadConfiguration() {
  let contents;
  try {
    contents = await readFile(envPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`File .env tidak ditemukan di ${repositoryRoot}.`);
    }
    throw error;
  }

  const fileValues = parseEnv(contents);
  const getValue = (name) => process.env[name] || fileValues[name];
  const config = {
    supabaseUrl: getValue("SUPABASE_URL")?.replace(/\/+$/u, ""),
    serviceRoleKey: getValue("SUPABASE_SERVICE_ROLE_KEY"),
    adminPassword: getValue("ADMIN_TEST_PASSWORD"),
    staffPassword: getValue("STAFF_TEST_PASSWORD"),
    appBaseUrl: (getValue("APP_BASE_URL") || "http://localhost:5173").replace(
      /\/+$/u,
      "",
    ),
  };

  const missing = [];
  if (!config.supabaseUrl) missing.push("SUPABASE_URL");
  if (!config.serviceRoleKey) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!config.adminPassword) missing.push("ADMIN_TEST_PASSWORD");
  if (!config.staffPassword) missing.push("STAFF_TEST_PASSWORD");
  if (missing.length > 0) {
    throw new Error(`Tambahkan variabel berikut ke .env: ${missing.join(", ")}.`);
  }

  for (const [name, password] of [
    ["ADMIN_TEST_PASSWORD", config.adminPassword],
    ["STAFF_TEST_PASSWORD", config.staffPassword],
  ]) {
    if (password.length < 8) {
      throw new Error(`${name} harus berisi minimal 8 karakter.`);
    }
  }

  const supabaseUrl = new URL(config.supabaseUrl);
  if (!["http:", "https:"].includes(supabaseUrl.protocol)) {
    throw new Error("SUPABASE_URL harus menggunakan HTTP atau HTTPS.");
  }

  const appBaseUrl = new URL(config.appBaseUrl);
  if (!["http:", "https:"].includes(appBaseUrl.protocol)) {
    throw new Error("APP_BASE_URL harus menggunakan HTTP atau HTTPS.");
  }

  return config;
}

function createRequest(config) {
  return async (path, options = {}) => {
    const response = await fetch(`${config.supabaseUrl}${path}`, {
      ...options,
      headers: {
        apikey: config.serviceRoleKey,
        authorization: `Bearer ${config.serviceRoleKey}`,
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
    });

    const responseText = await response.text();
    let body;
    try {
      body = responseText ? JSON.parse(responseText) : null;
    } catch {
      throw new Error(`Respons Supabase bukan JSON (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      const message =
        body?.msg || body?.message || body?.error_description || "Permintaan ditolak.";
      throw new Error(`Permintaan Supabase gagal (HTTP ${response.status}): ${message}`);
    }

    return body;
  };
}

async function findUser(request, email) {
  const pageSize = 1000;

  for (let page = 1; ; page += 1) {
    const result = await request(
      `/auth/v1/admin/users?page=${page}&per_page=${pageSize}`,
    );
    const users = result?.users;
    if (!Array.isArray(users)) {
      throw new Error("Respons daftar akun Supabase tidak memiliki daftar users.");
    }

    const match = users.find(
      (user) => user.email?.toLowerCase() === email.toLowerCase(),
    );
    if (match) {
      return match;
    }
    if (users.length < pageSize) {
      return null;
    }
  }
}

async function ensureUser(request, { email, password, role }) {
  const existingUser = await findUser(request, email);
  const user = existingUser
    ? await request(`/auth/v1/admin/users/${encodeURIComponent(existingUser.id)}`, {
        method: "PUT",
        body: JSON.stringify({ password, email_confirm: true }),
      })
    : await request("/auth/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({ email, password, email_confirm: true }),
      });

  if (!user?.id) {
    throw new Error(`Supabase tidak mengembalikan ID untuk ${email}.`);
  }

  await request("/rest/v1/staff_profiles?on_conflict=user_id", {
    method: "POST",
    headers: {
      prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify([{ user_id: user.id, role, is_active: true }]),
  });

  console.log(`${existingUser ? "Diperbarui" : "Dibuat"}: ${email} (${role}).`);
}

async function printTableUrls(request, appBaseUrl) {
  const tables = await request(
    "/rest/v1/dining_tables?select=label,public_code,is_active",
  );
  if (!Array.isArray(tables) || tables.length !== 10) {
    throw new Error(
      `Diharapkan 10 meja di database, ditemukan ${Array.isArray(tables) ? tables.length : "respons tidak valid"}.`,
    );
  }

  const codePattern = /^[23456789abcdefghjkmnpqrstuvwxyz]{8}$/u;
  for (const table of tables) {
    if (!codePattern.test(table.public_code)) {
      throw new Error(`Kode QR untuk ${table.label} tidak valid.`);
    }
  }

  tables.sort((left, right) =>
    left.label.localeCompare(right.label, "id", { numeric: true }),
  );

  console.log(`\nURL QR meja (basis: ${appBaseUrl}):`);
  for (const table of tables) {
    const inactiveLabel = table.is_active ? "" : " (nonaktif)";
    console.log(`${table.label}${inactiveLabel}: ${appBaseUrl}/m/${table.public_code}`);
  }
}

async function main() {
  const config = await loadConfiguration();
  const request = createRequest(config);

  await ensureUser(request, {
    email: "admin@contoh.test",
    password: config.adminPassword,
    role: "admin",
  });
  await ensureUser(request, {
    email: "staf@contoh.test",
    password: config.staffPassword,
    role: "staf",
  });
  await printTableUrls(request, config.appBaseUrl);
}

main().catch((error) => {
  console.error(`Gagal menyiapkan akun uji: ${error.message}`);
  process.exitCode = 1;
});
