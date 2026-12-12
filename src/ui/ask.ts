// The site's own questions, in place of the browser's confirm(): a dialog in the studio's look
// (`.confirm` in src/style.css, which every page behind the sign-in loads, as the studio's Record
// questions are), its buttons named for what they do rather than OK and Cancel. One is made for a
// question and gone once it is answered. Nothing on the site calls confirm(), alert() or prompt().
// `pickMany` is the same dialog with a list to check: which recordings to download.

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
  const no = choiceButton(question.no ?? 'Cancel', 'no', 'button ghost');
  const yes = choiceButton(question.yes, 'yes', question.danger ? 'button danger' : 'button');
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

function choiceButton(label: string, value: string, className: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'submit';
  button.value = value;
  button.className = className;
  button.textContent = label;
  return button;
}

/** One thing to choose in `pickMany`: its id, its name, a line under it, and a picture beside it. */
export interface Pickable {
  id: number;
  label: string;
  detail?: string;
  /** A small picture: a recording's first frame. */
  image?: string;
}

export interface Choice {
  title: string;
  text?: string;
  items: Pickable[];
  /** The button that goes ahead, named for what it does with the number chosen: "Download 3". */
  yes: (chosen: number) => string;
}

/**
 * Asks which of a list, each with a check (none checked at first, and Select all to check every one),
 * in the same dialog as `ask`. Answers the ids chosen, in the list's order; none when it is closed
 * another way (Cancel, Escape, a click outside).
 */
export function pickMany(choice: Choice): Promise<number[]> {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm confirm-pick';
  const title = document.createElement('h2');
  title.id = `ask-${Math.random().toString(36).slice(2)}`;
  title.textContent = choice.title;
  dialog.setAttribute('aria-labelledby', title.id);
  const form = document.createElement('form');
  form.method = 'dialog';
  form.append(title);
  if (choice.text) {
    const text = document.createElement('p');
    text.textContent = choice.text;
    form.append(text);
  }
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'confirm-all';
  const list = document.createElement('ul');
  list.className = 'confirm-list';
  const boxes = choice.items.map((item) => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: String(item.id) });
    label.append(box);
    if (item.image) {
      const img = Object.assign(document.createElement('img'), { src: item.image, alt: '', loading: 'lazy', decoding: 'async' });
      // No first frame on the server (an older take): the dark tile stays, without a broken picture's mark.
      img.addEventListener('error', () => img.removeAttribute('src'), { once: true });
      label.append(img);
    }
    const words = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = item.label;
    words.append(name);
    if (item.detail) {
      const detail = document.createElement('small');
      detail.textContent = item.detail;
      words.append(detail);
    }
    label.append(words);
    li.append(label);
    list.append(li);
    return box;
  });
  const no = choiceButton('Cancel', 'no', 'button ghost');
  const yes = choiceButton('', 'yes', 'button');
  const chosen = () => boxes.filter((b) => b.checked);
  const paint = () => {
    const n = chosen().length;
    yes.textContent = choice.yes(n);
    yes.disabled = n === 0;
    all.textContent = n === boxes.length ? 'Select none' : 'Select all';
  };
  list.addEventListener('change', paint);
  all.addEventListener('click', () => {
    const every = chosen().length < boxes.length;
    for (const b of boxes) b.checked = every;
    paint();
  });
  paint();
  const actions = document.createElement('div');
  actions.className = 'confirm-actions';
  actions.append(no, yes);
  form.append(all, list, actions);
  dialog.append(form);
  dialog.addEventListener('click', (event) => {
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (event.target === dialog && outside) dialog.close('no');
  });
  document.body.append(dialog);
  dialog.showModal();
  (boxes[0] ?? no).focus();
  return new Promise((resolve) => {
    dialog.addEventListener(
      'close',
      () => {
        resolve(dialog.returnValue === 'yes' ? chosen().map((b) => Number(b.value)) : []);
        dialog.remove();
      },
      { once: true },
    );
  });
}
