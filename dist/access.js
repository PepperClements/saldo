// HTTPS Hosting always uses the shared backend. A locally opened ZIP is a separate demo.
if (location.protocol !== 'file:') document.documentElement.classList.add('auth-pending');
