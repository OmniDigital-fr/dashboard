import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  CalendarDays,
  CheckSquare,
  Image,
  Users,
  ShieldCheck,
  Sparkles,
  Settings,
  LogOut,
  Search,
  Bell,
  ArrowUpRight,
  Plus,
  Menu,
  Building2,
  Sun,
  Moon,
} from "lucide-react";
import { Button } from "./components/ui/button";
import "./style.css";
type User = { id: string; name: string; email: string };
type Brand = { id: string; name: string };
type Task = { id: string; title: string; done: boolean };
type Activity = { id: string; message: string; createdAt: string };
type Data = { tasks: Task[]; activities: Activity[] };
async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch("/api" + path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Connexion impossible");
  return data;
}
const navigation = [
  ["Vue d’ensemble", LayoutDashboard],
  ["Tâches", CheckSquare],
  ["Calendrier", CalendarDays],
  ["Publications", Image],
  ["Approbations", ShieldCheck],
  ["Collaborateurs", Users],
  ["Assistant IA", Sparkles],
  ["Paramètres", Settings],
] as const;
function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [brands, setBrands] = useState<Brand[]>([]),
    [brand, setBrand] = useState(""),
    [data, setData] = useState<Data>({ tasks: [], activities: [] }),
    [page, setPage] = useState("Vue d’ensemble"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [mobile, setMobile] = useState(false),
    [notifications, setNotifications] = useState(false),
    [dark, setDark] = useState(false),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    api<User>("/me")
      .then(setUser)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!user) return;
    api<Brand[]>("/brands")
      .then((list) => {
        setBrands(list);
        setBrand((current) =>
          list.some((b) => b.id === current) ? current : list[0]?.id || "",
        );
      })
      .catch((e) => setError(e.message));
  }, [user, refresh]);
  useEffect(() => {
    setData({ tasks: [], activities: [] });
  }, [brand]);
  useEffect(() => {
    if (!brand) return;
    let active = true;
    api<Data>(`/brands/${brand}/dashboard`)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [brand, refresh]);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setRefresh((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await action(async () =>
      setUser(
        await api<User>("/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: f.get("email"),
            password: f.get("password"),
          }),
        }),
      ),
    );
  }
  const taskForm = (
    <form
      className="task-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const title = new FormData(form).get("title");
        void action(async () => {
          await api(`/brands/${brand}/tasks`, {
            method: "POST",
            body: JSON.stringify({ title }),
          });
          form.reset();
        });
      }}
    >
      <input
        aria-label="Nouvelle tâche"
        name="title"
        placeholder="Ajouter une tâche à cette marque…"
        required
        maxLength={200}
      />
      <Button disabled={busy || !brand}>
        <Plus size={17} /> Ajouter
      </Button>
    </form>
  );
  const tasks = (
    <>
      {taskForm}
      <div className="task-list">
        {data.tasks
          .filter((t) =>
            t.title
              .toLocaleLowerCase("fr")
              .includes(query.toLocaleLowerCase("fr")),
          )
          .map((t) => (
            <label className="task" key={t.id}>
              <input
                type="checkbox"
                checked={t.done}
                disabled={busy}
                onChange={() => {
                  setData((current) => ({
                    ...current,
                    tasks: current.tasks.map((task) =>
                      task.id === t.id ? { ...task, done: !t.done } : task,
                    ),
                  }));
                  void action(async () => {
                    try {
                      await api(`/brands/${brand}/tasks/${t.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ done: !t.done }),
                      });
                    } catch (error) {
                      setData((current) => ({
                        ...current,
                        tasks: current.tasks.map((task) =>
                          task.id === t.id ? { ...task, done: t.done } : task,
                        ),
                      }));
                      throw error;
                    }
                  });
                }}
              />
              <span className={t.done ? "done" : ""}>{t.title}</span>
              <small>{t.done ? "Terminée" : "À faire"}</small>
            </label>
          ))}
        {!data.tasks.length && (
          <div className="empty">
            Votre espace est prêt.
            <br />
            <span>Créez votre première tâche pour commencer.</span>
          </div>
        )}
      </div>
    </>
  );
  if (loading)
    return (
      <main className="login">
        <p>Chargement de votre espace…</p>
      </main>
    );
  if (!user)
    return (
      <main className="login">
        <div className="login-copy">
          <p className="eyebrow">OMNI DIGITAL / CONTROL CENTER</p>
          <h1>
            Toutes vos marques.
            <br />
            Un seul point de vue.
          </h1>
          <p>
            Votre espace de travail pour coordonner les projets et faire avancer
            l’agence.
          </p>
        </div>
        <form onSubmit={login} className="login-card">
          <span className="tag">ESPACE SÉCURISÉ</span>
          <h2>Bienvenue à nouveau</h2>
          <p>Connectez-vous à votre centre de gestion.</p>
          <label>
            Adresse e-mail
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Mot de passe
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            {busy ? "Connexion…" : "Se connecter"} <ArrowUpRight size={18} />
          </Button>
          <small>
            Accès sur invitation de l’administrateur.
            <br />
            MFA : non disponible dans cette version.
          </small>
        </form>
      </main>
    );
  return (
    <div className={dark ? "shell dark" : "shell"}>
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <div className="wordmark">
          OMNI DIGITAL<span>CONTROL CENTER</span>
        </div>
        <small className="logo-note">Emplacement du logo officiel</small>
        <p className="nav-label">ESPACE DE TRAVAIL</p>
        <nav>
          {navigation.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "active" : ""}
              onClick={() => {
                setPage(name);
                setMobile(false);
              }}
            >
              <Icon size={19} />
              {name}
              {name === "Assistant IA" && <small>BIENTÔT</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-note">
            <span className="status-dot" /> Espace privé de l’agence
            <p>
              Des marques connectées.
              <br />
              Des équipes alignées.
            </p>
          </div>
          <button
            onClick={() =>
              void action(async () => {
                await api("/auth/logout", { method: "POST" });
                setUser(null);
                setBrands([]);
                setBrand("");
              })
            }
          >
            <LogOut size={18} /> Se déconnecter
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="icon mobile-toggle"
            aria-label="Afficher le menu"
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>
          <label className="brand-select">
            <Building2 size={18} />
            <select
              aria-label="Marque active"
              disabled={busy}
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value);
                setQuery("");
              }}
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <div className="header-right">
            <button
              className="icon"
              aria-label="Changer le thème"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button
              className="icon"
              aria-label="Afficher les notifications"
              onClick={() => setNotifications(!notifications)}
            >
              <Bell size={20} />
            </button>
            <span className="avatar">
              {user.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="user-name">
              {user.name}
              <small>Espace agence</small>
            </span>
          </div>
        </header>
        <main className="content">
          {notifications && (
            <div className="notice" role="status">
              Notifications : aucun service de notification connecté pour le
              moment.
            </div>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="breadcrumb">
            Espace de travail <span>/</span> {page}
          </div>
          <div className="page-heading">
            <div>
              <p className="eyebrow">VOTRE AGENCE, EN MOUVEMENT</p>
              <h1>
                {page === "Vue d’ensemble"
                  ? `Bonjour, ${user.name.split(" ")[0]}.`
                  : page}
              </h1>
              <p>
                {page === "Vue d’ensemble"
                  ? "Une vue claire pour avancer sur l’essentiel."
                  : brands.find((b) => b.id === brand)?.name}
              </p>
            </div>
            <span className="date">
              {new Intl.DateTimeFormat("fr-FR", {
                dateStyle: "full",
                timeZone: "Europe/Paris",
              }).format(new Date())}
            </span>
          </div>
          {["Vue d’ensemble", "Tâches"].includes(page) ? (
            <>
              <div className="summary">
                <article>
                  <span>
                    Tâches à réaliser <CheckSquare size={18} />
                  </span>
                  <strong>{data.tasks.filter((t) => !t.done).length}</strong>
                  <small>Dans votre marque active</small>
                </article>
                <article>
                  <span>
                    Tâches terminées <ShieldCheck size={18} />
                  </span>
                  <strong>{data.tasks.filter((t) => t.done).length}</strong>
                  <small>Du travail qui avance</small>
                </article>
                <article>
                  <span>
                    Marques accessibles <Building2 size={18} />
                  </span>
                  <strong>{brands.length.toString().padStart(2, "0")}</strong>
                  <small>Des espaces indépendants</small>
                </article>
                <article>
                  <span>
                    Publications <CalendarDays size={18} />
                  </span>
                  <strong className="muted">—</strong>
                  <small>Intégration Meta à venir</small>
                </article>
              </div>
              <div className="grid">
                <section className="panel tasks-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Le cap de la journée</h2>
                      <p>Les prochaines actions de votre marque.</p>
                    </div>
                    <CheckSquare size={20} />
                  </div>
                  <label className="search">
                    <Search size={17} />
                    <input
                      placeholder="Rechercher une tâche…"
                      aria-label="Rechercher une tâche"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  {tasks}
                </section>
                <section className="focus">
                  <span className="tag">VOTRE ESPACE DE TRAVAIL</span>
                  <h2>
                    Moins de dispersion.
                    <br />
                    Plus de perspective.
                  </h2>
                  <p>
                    Chaque marque dispose de ses tâches et de son historique.
                    Changez d’espace depuis la barre supérieure.
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => setPage("Paramètres")}
                  >
                    Gérer les marques <ArrowUpRight size={17} />
                  </Button>
                  <div className="focus-lines" aria-hidden="true" />
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Activité récente</h2>
                      <p>Le fil de votre espace.</p>
                    </div>
                    <span className="live">EN DIRECT</span>
                  </div>
                  {data.activities.length ? (
                    data.activities.map((a) => (
                      <div className="activity" key={a.id}>
                        <span className="activity-dot" />
                        <div>
                          {a.message}
                          <small>
                            {new Date(a.createdAt).toLocaleString("fr-FR", {
                              timeZone: "Europe/Paris",
                            })}
                          </small>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="empty">
                      Les actions réalisées apparaîtront ici.
                    </p>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Vos prochains rendez-vous</h2>
                      <p>Calendrier éditorial</p>
                    </div>
                    <CalendarDays size={20} />
                  </div>
                  <div className="empty">
                    <CalendarDays size={30} />
                    <p>Aucun calendrier connecté</p>
                    <span>
                      La programmation et la validation des publications seront
                      disponibles dans une prochaine phase.
                    </span>
                  </div>
                  <Button variant="ghost" onClick={() => setPage("Calendrier")}>
                    Voir le statut du module <ArrowUpRight size={16} />
                  </Button>
                </section>
              </div>
            </>
          ) : page === "Paramètres" ? (
            <section className="panel">
              <h2>Marques et profil</h2>
              <p>
                {user.name} · {user.email}
              </p>
              <p>
                Seuls les administrateurs d’un espace peuvent créer une marque.
              </p>
              <form
                className="task-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  void action(async () => {
                    await api("/brands", {
                      method: "POST",
                      body: JSON.stringify({
                        name: new FormData(f).get("name"),
                      }),
                    });
                    f.reset();
                  });
                }}
              >
                <input
                  aria-label="Nom de la nouvelle marque"
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="Nom de la nouvelle marque"
                />
                <Button disabled={busy}>Créer une marque</Button>
              </form>
              <ul>
                {brands.map((b) => (
                  <li key={b.id}>{b.name}</li>
                ))}
              </ul>
              <p>
                MFA, invitations et gestion des permissions : non disponibles
                dans cette version. Les permissions sont contrôlées par le
                serveur.
              </p>
            </section>
          ) : (
            <section className="panel unavailable">
              <Sparkles size={32} />
              <h2>{page} : module à venir</h2>
              <p>
                Ce module n’est pas encore opérationnel. Aucune publication,
                connexion externe ou action d’IA n’est effectuée.
              </p>
              <Button onClick={() => setPage("Vue d’ensemble")}>
                Revenir au tableau de bord
              </Button>
            </section>
          )}
          <footer>
            OMNI DIGITAL CONTROL CENTER{" "}
            <span>Un espace pour voir plus loin.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
