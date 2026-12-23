const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');

(function () {
	const items = document.querySelectorAll('.reveal');
	if (reduced || !('IntersectionObserver' in window)) {
		items.forEach((el) => el.classList.add('is-visible'));
		return;
	}
	const io = new IntersectionObserver((entries) => {
		entries.forEach((e) => {
			if (e.isIntersecting) {
				e.target.classList.add('is-visible');
				io.unobserve(e.target);
			}
		});
	}, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
	items.forEach((el) => io.observe(el));
})();

(function () {
	const u = ['al', 'ex'].join('');
	const d = ['ale', 'pax', '.com'].join('');
	const addr = u + '@' + d;
	document.querySelectorAll('[data-email]').forEach((a) => {
		a.href = 'mailto:' + addr;
		a.setAttribute('aria-label', a.textContent.trim() + ': ' + addr);
	});
})();

(function () {
	const r = document.documentElement, b = document.getElementById('theme-toggle'), h = document.querySelector('.site-header');
	const set = (t) => {
		const l = t === 'light';
		r.dataset.theme = t;
		b.setAttribute('aria-pressed', l);
		b.setAttribute('aria-label', 'Switch to ' + (l ? 'dark' : 'light') + ' theme');
		document.getElementById('tc').content = l ? '#F5F7F9' : '#0E1116';
	};
	set(r.dataset.theme || 'dark');
	b.onclick = () => {
		const t = r.dataset.theme === 'light' ? 'dark' : 'light';
		set(t);
		try { localStorage.setItem('theme', t); } catch (e) { }
	};
	const sc = () => h.classList.toggle('is-scrolled', scrollY > 8);
	sc();
	addEventListener('scroll', sc, { passive: true });
})();

if (!reduced) {
	document.querySelectorAll('a[href^="#"]').forEach((a) => {
		a.addEventListener('click', (ev) => {
			const id = a.getAttribute('href');
			if (!id || id.length < 2) return;
			const t = document.querySelector(id);
			if (!t) return;
			ev.preventDefault();
			t.scrollIntoView({ behavior: 'smooth', block: 'start' });
			history.pushState(null, '', id);
		});
	});
}
