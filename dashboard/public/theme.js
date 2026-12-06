// Runs before first paint so the page opens in the saved or system theme instead of flashing dark.
(() => {
  let t = null;
  try { t = localStorage.getItem("foreman-theme"); } catch {}
  if (t !== "light" && t !== "dark") t = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.setAttribute("data-bs-theme", t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "light" ? "#f6f8fb" : "#151f2c");
})();
