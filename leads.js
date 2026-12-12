const dialog = document.querySelector('#lead-dialog');
const form = document.querySelector('#lead-form');
const status = document.querySelector('#lead-status');
const plan = document.querySelector('#lead-plan');

if (window.NEXORA_LEADS?.mode === 'demo') {
  function syncPlan() {
    const available = form.elements.service.value === 'bots';
    plan.hidden = !available;
    form.elements.plan.disabled = !available;
    if (!available) form.elements.plan.value = '';
  }

  form.elements.service.addEventListener('change', syncPlan);

  for (const button of document.querySelectorAll('[data-lead]')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      form.reset();
      form.elements.service.value = button.dataset.lead;
      form.elements.plan.value = button.dataset.leadPlan || '';
      syncPlan();
      status.textContent = '';
      dialog.showModal();
    });
  }

  dialog.querySelector('.lead-close').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', event => {
    event.preventDefault();
    status.textContent = 'Тестовый сценарий завершён. Заявка не отправлена.';
    status.focus();
  });
}
