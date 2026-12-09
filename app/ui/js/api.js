async function call(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: method === "GET" ? {} : { "content-type": "application/json", "x-splats": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.code ?? `HTTP ${res.status}`);
    err.code = data?.code ?? `http_${res.status}`;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => call("GET", path),
  post: (path, body = {}) => call("POST", path, body),
  put: (path, body = {}) => call("PUT", path, body),
  del: (path) => call("DELETE", path, {}),
  /** Sends a file as is (backups). */
  async upload(path, file) {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/octet-stream", "x-splats": "1" }, body: file });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(data?.code ?? `HTTP ${res.status}`);
      err.code = data?.code ?? `http_${res.status}`;
      throw err;
    }
    return data;
  },
};
