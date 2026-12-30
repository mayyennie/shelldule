// The welcome row: each friend waves and says hello in turn. Tap one to say hi back.
(function () {
  const friends = Array.from(document.querySelectorAll('.friend'));
  if (!friends.length) return;
  let turn = Math.max(0, friends.findIndex((f) => f.classList.contains('star')));
  let timer = null;

  function greet(f, ms) {
    friends.forEach((x) => { if (x !== f) x.classList.remove('talking'); });
    f.querySelector('.bubble').textContent = f.dataset.line;
    f.classList.remove('waving');
    void f.offsetWidth; // restart the hop
    f.classList.add('waving', 'talking');
    clearTimeout(f._wave); clearTimeout(f._talk);
    f._wave = setTimeout(() => f.classList.remove('waving'), 900);
    f._talk = setTimeout(() => f.classList.remove('talking'), ms);
  }

  function next() {
    greet(friends[turn], 2200);
    turn = (turn + 1) % friends.length;
  }

  function loop() { clearInterval(timer); timer = setInterval(next, 2600); }

  friends.forEach((f) => f.addEventListener('click', () => {
    turn = (friends.indexOf(f) + 1) % friends.length;
    greet(f, 2600);
    loop();
  }));

  setTimeout(() => { next(); loop(); }, 500);
})();
