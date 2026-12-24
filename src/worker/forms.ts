/**
 * Runs inside every frame of the visited page, in a separate world the page's own scripts can't change.
 * Only looks: never types, clicks or reads what someone wrote. It is text because it runs in another browser.
 */
export const FIND_FORMS = String.raw`(() => {
  const PASSWORD = /passw|passcode|contrase|\bsenha\b|\bclave\b|kennwort|mot de passe/i;
  const CARD = /card.?(?:num|no\b)|cc.?num|\bcvv2?\b|\bcvc2?\b|n[uú]mero.{0,12}(?:tarjeta|cart[aã]o)|(?:tarjeta|cart[aã]o).{0,12}n[uú]mero/i;
  const NOT_TYPED = ["hidden", "submit", "button", "checkbox", "radio", "search"];
  const found = { password: false, card: false };
  let left = 20000;
  const look = (root) => {
    for (const element of root.querySelectorAll("*")) {
      if (left-- <= 0) return;
      if (element.shadowRoot) look(element.shadowRoot);
      if (element.localName !== "input" || NOT_TYPED.includes(element.type)) continue;
      if (!element.checkVisibility({ visibilityProperty: true })) continue;
      const labels = [...(element.labels ?? [])].map((label) => label.textContent);
      const words = [element.name, element.id, element.placeholder, element.ariaLabel, ...labels].join(" ").slice(0, 1000);
      const hint = element.autocomplete;
      // Checked first, because card forms often hide the security code like a password.
      if (hint.startsWith("cc-") || CARD.test(words)) found.card = true;
      else if (element.type === "password" || hint.endsWith("-password") || PASSWORD.test(words)) found.password = true;
    }
  };
  look(document);
  return found;
})()`;
