export function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}
