// The site's own questions, in place of the browser's confirm(): a dialog in the studio's look
// (`.confirm` in src/style.css, which every page behind the sign-in loads, as the studio's Record
// questions are), its buttons named for what they do rather than OK and Cancel. One is made for a
// question and gone once it is answered. Nothing on the site calls confirm(), alert() or prompt().

export interface Question {
  /** The question itself: "Delete “Inter vs AC Milan”?" */
  title: string;
  /** What follows from yes, when there is more to say. */
  text?: string;
  /** The button that goes ahead, named for what it does: "Delete", "Disconnect". */
  yes: string;
  /** The one that does not: "Cancel" unless the question has better words. */
  no?: string;
  /** Going ahead cannot be taken back: that button in red, and the focus on the other. */
  danger?: boolean;
}

/** Asks, and answers true for yes; Escape, a click outside and the other button are no. */
export function ask(question: Question): Promise<boolean> {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm';
  const title = document.createElement('h2');
  title.id = `ask-${Math.random().toString(36).slice(2)}`;
  title.textContent = question.title;
  dialog.setAttribute('aria-labelledby', title.id);
  const form = document.createElement('form');
  form.method = 'dialog';
  form.append(title);
  if (question.text) {
    const text = document.createElement('p');
    text.textContent = question.text;
    form.append(text);
  }
  const no = choice(question.no ?? 'Cancel', 'no', 'button ghost');
  const yes = choice(question.yes, 'yes', question.danger ? 'button danger' : 'button');
  const actions = document.createElement('div');
  actions.className = 'confirm-actions';
  actions.append(no, yes);
  form.append(actions);
  dialog.append(form);
  // A click on the backdrop lands on the dialog itself, outside its box.
  dialog.addEventListener('click', (event) => {
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (event.target === dialog && outside) dialog.close('no');
  });
  document.body.append(dialog);
  dialog.showModal();
  // Enter takes the focused button: for what cannot be undone, that is the safe one.
  (question.danger ? no : yes).focus();
  return new Promise((resolve) => {
    dialog.addEventListener(
      'close',
      () => {
        resolve(dialog.returnValue === 'yes');
        dialog.remove();
      },
      { once: true },
    );
  });
}

function choice(label: string, value: string, className: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'submit';
  button.value = value;
  button.className = className;
  button.textContent = label;
  return button;
}
