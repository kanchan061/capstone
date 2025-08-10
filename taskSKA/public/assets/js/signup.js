const form = document.getElementById('form');
const msg = document.getElementById('msg');

function show(type, text){
  msg.className = 'notice ' + (type === 'error' ? 'error' : 'success');
  msg.textContent = text;
  msg.style.display = 'block';
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.style.display = 'none';

  const fullName = form.fullName.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;

  if(!/^[A-Za-z]{1,150}$/.test(fullName)){
    return show('error', 'Full name must contain only letters and be less than 150 characters.');
  }
  if(!/^\S+@\S+\.\S+$/.test(email)){
    return show('error', 'Please enter a valid email address.');
  }
  if(password.length < 8 || password.length > 150){
    return show('error', 'Password must be between 8 and 150 characters.');
  }

  try{
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password })
    });
    const data = await res.json();
    if(!res.ok){ throw new Error(data.error || 'Registration failed'); }
    show('success', data.message || 'Registration successful! Please check your email for a verification link.');
   setTimeout(() => { window.location.href = 'login.html'; }, 1200);
  }catch(err){
    show('error', err.message);
  }
});
