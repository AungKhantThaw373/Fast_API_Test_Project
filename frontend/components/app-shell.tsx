'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { ThemeToggle } from '@/components/theme-toggle';

type AppSection = 'library' | 'wiki' | 'settings' | 'diagnostics';

const NAV: { id: AppSection; href: string; label: string }[] = [
	{ id: 'library', href: '/dashboard', label: 'Library' },
	{ id: 'wiki', href: '/wiki', label: 'Wiki' },
	{ id: 'settings', href: '/settings', label: 'Settings' },
	{ id: 'diagnostics', href: '/diagnostics', label: 'Diagnostics' },
];

export function AppShell({
	active,
	user,
	showBottomNav = true,
	rail,
	aside,
	lockPage = false,
	children,
}: {
	active: AppSection;
	user?: string | null;
	showBottomNav?: boolean;
	rail?: React.ReactNode;
	aside?: React.ReactNode;
	lockPage?: boolean;
	children: React.ReactNode;
}) {
	const router = useRouter();
	const initial = (user?.trim()?.[0] ?? 's').toUpperCase();

	async function signOut() {
		try { await api.logout(); } finally { router.replace('/login'); }
	}

	return (
		<div className={`app-frame${lockPage ? " app-frame-locked" : ""}${aside ? " app-frame-with-aside" : ""}`}>
			<a className="skip-link" href="#main-content">Skip to content</a>
			<aside className="app-rail" aria-label="Workspace">
				<Link className="app-rail-brand" href="/dashboard">
					<span className="app-rail-mark" aria-hidden="true">s</span>
					<span><strong>stillroom</strong><small>a place for the pages</small></span>
				</Link>
				<div className="app-rail-label">Workspace</div>
				<nav className="app-rail-nav">
					{NAV.map((item) => (
						<Link key={item.id} href={item.href} aria-current={active === item.id ? 'page' : undefined}>
							{item.label}
						</Link>
					))}
				</nav>
				{rail && <div className="app-rail-story">{rail}</div>}
				<div className="app-rail-foot">
					<div className="app-rail-user">
						<span className="app-avatar" aria-hidden="true">{initial}</span>
						<div><strong>{user || 'Your account'}</strong><Link href="/settings">Account settings</Link></div>
					</div>
					<div className="app-rail-tools"><ThemeToggle /><button className="app-rail-signout" onClick={() => void signOut()}>Sign out</button></div>
				</div>
			</aside>
			<div className="app-main">
				<header className="app-mobile-header">
					<Link className="app-mobile-brand" href="/dashboard"><span className="app-rail-mark">s</span>stillroom</Link>
					<div className="app-mobile-tools">
						<ThemeToggle compact />
						<Link className="app-mobile-account" href="/settings">{user || 'Account'}</Link>
					</div>
				</header>
				{children}
			</div>
			{aside && <aside className="app-aside">{aside}</aside>}
			{showBottomNav && (
				<nav className="app-bottom-nav" aria-label="Workspace, compact">
					{NAV.map((item) => (
						<Link key={item.id} href={item.href} aria-current={active === item.id ? 'page' : undefined}>{item.label}</Link>
					))}
				</nav>
			)}
		</div>
	);
}