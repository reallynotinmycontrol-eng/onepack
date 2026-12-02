/**
 * Normalised path for redirect matching: no host, leading slash, no trailing
 * slash, lowercase, no query or fragment. "/" stays "/".
 */
export function normalisePath(urlOrPath: string): string {
  let path = urlOrPath;
  try {
    path = new URL(urlOrPath, "https://placeholder.invalid").pathname;
  } catch {
    // keep as-is
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // malformed escapes: keep raw
  }
  path = path.toLowerCase().replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path;
}
