export function validateName(name) {
  return /^[A-Za-z]{1,150}$/.test(name); // letters only, <150
}
export function validateEmail(email) {
  return /^\S+@\S+\.\S+$/.test(email);
}
export function validatePassword(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 150;
}
