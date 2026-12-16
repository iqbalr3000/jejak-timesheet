const port = process.env.PORT || 3100;

fetch(`http://127.0.0.1:${port}/api/health`).then(
  (res) => process.exit(res.ok ? 0 : 1),
  () => process.exit(1),
);
