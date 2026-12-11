// Aplica a preferência antes da primeira pintura, inclusive em páginas internas.
(() => {
  const key = "organizer-demo-theme-v1";
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  let preference = "system";
  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark") preference = saved;
  } catch { /* O tema continua disponível nesta sessão. */ }

  function applyTheme() {
    document.documentElement.dataset.theme = preference === "system"
      ? (system.matches ? "dark" : "light")
      : preference;
  }

  applyTheme();
  system.addEventListener?.("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    const choice = document.getElementById("theme-choice");
    if (!choice) return;
    choice.value = preference;
    choice.addEventListener("change", () => {
      preference = choice.value;
      applyTheme();
      try { localStorage.setItem(key, preference); } catch { /* Sessão sem persistência. */ }
    });
  });
})();
