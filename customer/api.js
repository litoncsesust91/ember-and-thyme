export async function request(path, method = "GET", data) {
  const options = { method, cache: "no-store", credentials: "same-origin" };
  if (data !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || "The request failed. Try again.");
    error.status = response.status;
    throw error;
  }
  return body;
}
