import DashboardLayout from "@/components/DashboardLayout";
import { MapView } from "@/components/Map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTheme } from "@/contexts/ThemeContext";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/_core/trpc";
import {
  Bell,
  EyeOff,
  History,
  LogOut,
  MapPin,
  Navigation,
  Play,
  Settings as SettingsIcon,
  ShieldCheck,
  Smartphone,
  Square,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

function getDeviceIdentifier(): string {
  const key = "familytrack-device-id";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = window.crypto.randomUUID();
    window.localStorage.setItem(key, id);
  }
  return id;
}

function fmtDate(value: Date | string | number | null | undefined): string {
  if (value == null) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

function fmtCoords(lat: number | string, lng: number | string): string {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return "—";
  return `${la.toFixed(5)}, ${lo.toFixed(5)}`;
}

/* ------------------------------------------------------------------ */
/* sharing controls (start / share live location / stop)              */
/* ------------------------------------------------------------------ */

function SharingControls({
  overview,
}: {
  overview: { activeSession: { id: string } | null } | undefined;
}) {
  const utils = trpc.useUtils();
  const [deviceName, setDeviceName] = useState("This browser");
  const activeSession = overview?.activeSession ?? null;

  const invalidate = () => void utils.tracking.overview.invalidate();

  const startMutation = trpc.tracking.start.useMutation({
    onSuccess: () => {
      toast.success("Location sharing started on this device.");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const ingestMutation = trpc.tracking.ingest.useMutation({
    onSuccess: () => {
      toast.success("Live location shared.");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const stopMutation = trpc.tracking.stop.useMutation({
    onSuccess: () => {
      toast.success("Location sharing stopped.");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleStart = (e: FormEvent) => {
    e.preventDefault();
    startMutation.mutate({
      deviceName: deviceName.trim() || "This browser",
      identifier: getDeviceIdentifier(),
    });
  };

  const handleShareLocation = () => {
    if (!activeSession) return toast.error("Start sharing first.");
    if (!navigator.geolocation) {
      return toast.error("Geolocation is not available in this browser.");
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        ingestMutation.mutate({
          sessionId: activeSession.id,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
        }),
      (err) => toast.error(`Could not read your location: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!overview) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5" /> Your sharing controls
          {activeSession ? (
            <Badge>Sharing active</Badge>
          ) : (
            <Badge variant="secondary">Sharing off</Badge>
          )}
        </CardTitle>
        <CardDescription>
          Sharing stays off until you start it. Only people in your trusted
          groups can see your location, and only while a session is active.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {activeSession ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleShareLocation} disabled={ingestMutation.isPending}>
              <Navigation className="size-4" /> Share my live location
            </Button>
            <Button
              variant="destructive"
              onClick={() => stopMutation.mutate({ sessionId: activeSession.id })}
              disabled={stopMutation.isPending}
            >
              <Square className="size-4" /> Stop sharing
            </Button>
          </div>
        ) : (
          <form onSubmit={handleStart} className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="device-name">Device name</Label>
              <Input
                id="device-name"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={120}
              />
            </div>
            <Button type="submit" disabled={startMutation.isPending}>
              <Play className="size-4" /> Start sharing
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* authed sections                                                    */
/* ------------------------------------------------------------------ */

function OverviewSection() {
  const overviewQuery = trpc.tracking.overview.useQuery();
  const data = overviewQuery.data;
  const latest = data?.locations?.[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-muted-foreground">
          Your circle, your devices, and whether sharing is on right now.
        </p>
      </div>
      {overviewQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : overviewQuery.error ? (
        <p className="text-sm text-destructive">{overviewQuery.error.message}</p>
      ) : data ? (
        <>
          <SharingControls overview={data} />
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Smartphone className="size-4" /> Devices
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                {data.devices.length}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MapPin className="size-4" /> Latest location
                </CardTitle>
              </CardHeader>
              <CardContent>
                {latest ? (
                  <>
                    <div className="font-medium">{fmtCoords(latest.latitude, latest.longitude)}</div>
                    <div className="text-sm text-muted-foreground">{fmtDate(latest.recordedAt)}</div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No location shared yet.</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <EyeOff className="size-4" /> Sharing session
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.activeSession ? (
                  <>
                    <div className="font-medium">Active</div>
                    <div className="text-sm text-muted-foreground">
                      Started {fmtDate(data.activeSession.startedAt)}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No active session.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

function LiveSection() {
  const overviewQuery = trpc.tracking.overview.useQuery();
  const data = overviewQuery.data;
  const latest = data?.locations?.[0];
  const center =
    latest && Number.isFinite(Number(latest.latitude)) && Number.isFinite(Number(latest.longitude))
      ? { lat: Number(latest.latitude), lng: Number(latest.longitude) }
      : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Live map</h1>
        <p className="text-sm text-muted-foreground">
          Your most recently shared position. The map loads Google Maps via the
          platform config when it is configured.
        </p>
      </div>
      <SharingControls overview={data} />
      <Card>
        <CardContent className="pt-6">
          <MapView className="h-[420px] w-full rounded-xl" initialCenter={center} />
          {latest ? (
            <p className="pt-3 text-sm text-muted-foreground">
              Latest: {fmtCoords(latest.latitude, latest.longitude)} · {fmtDate(latest.recordedAt)}
            </p>
          ) : (
            <p className="pt-3 text-sm text-muted-foreground">
              No live position yet — start sharing and send your location above.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FamilySection() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const familyQuery = trpc.family.overview.useQuery();
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});

  const createMutation = trpc.family.create.useMutation({
    onSuccess: (group) => {
      toast.success(`Group “${group.name}” created.`);
      setGroupName("");
      void utils.family.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const inviteMutation = trpc.family.createInvite.useMutation({
    onSuccess: (invitation) => {
      setCodes((prev) => ({ ...prev, [invitation.groupId]: invitation.inviteCode }));
    },
    onError: (e) => toast.error(e.message),
  });
  const acceptMutation = trpc.family.acceptInvite.useMutation({
    onSuccess: (group) => {
      toast.success(`You joined “${group?.name ?? "the group"}”.`);
      setInviteCode("");
      void utils.family.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Family groups</h1>
        <p className="text-sm text-muted-foreground">
          Only group members with an active session can see each other's
          location. Invites expire and codes are single-purpose.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4" /> Create a group
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (groupName.trim().length >= 2) createMutation.mutate({ name: groupName.trim() });
              }}
            >
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Moazzam family"
                maxLength={120}
              />
              <Button type="submit" disabled={createMutation.isPending}>
                Create
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Join with an invite code</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (inviteCode.trim()) acceptMutation.mutate({ code: inviteCode.trim() });
              }}
            >
              <Input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Invite code"
                className="uppercase"
              />
              <Button type="submit" variant="secondary" disabled={acceptMutation.isPending}>
                Join
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {familyQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading groups…</p>
      ) : familyQuery.error ? (
        <p className="text-sm text-destructive">{familyQuery.error.message}</p>
      ) : (
        <div className="space-y-4">
          {(familyQuery.data ?? []).map((group) => (
            <Card key={group.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  {group.name}
                  {user && group.ownerId === user.id ? <Badge>Owner</Badge> : <Badge variant="secondary">Member</Badge>}
                </CardTitle>
                <CardDescription>
                  {group.members.length} member(s)
                  {group.ownerLocation
                    ? ` · owner last seen at ${fmtCoords(group.ownerLocation.latitude, group.ownerLocation.longitude)}`
                    : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-1 text-sm">
                  {group.members.map((m) => (
                    <li key={m.userId} className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{m.name}</span>
                      <span className="text-muted-foreground">
                        {m.role} · {m.sharingStatus ?? "sharing off"}
                        {m.deviceName ? ` · ${m.deviceName}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                {user && group.ownerId === user.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={inviteMutation.isPending}
                      onClick={() => inviteMutation.mutate({ groupId: group.id })}
                    >
                      Create invite code
                    </Button>
                    {codes[group.id] ? (
                      <code className="rounded bg-muted px-2 py-1 font-mono text-sm">{codes[group.id]}</code>
                    ) : (
                      <span className="text-xs text-muted-foreground">Group code: {group.inviteCode}</span>
                    )}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
          {(familyQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You are not in any group yet. Create one above or join with a code.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function DevicesSection() {
  const overviewQuery = trpc.tracking.overview.useQuery();
  const devices = overviewQuery.data?.devices ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Devices</h1>
        <p className="text-sm text-muted-foreground">
          Browsers register here when you start sharing. A production Android
          companion registers an <code>android</code> device row and calls the
          same authenticated endpoints — see DEPLOYMENT.md.
        </p>
      </div>
      <SharingControls overview={overviewQuery.data} />
      <Card>
        <CardContent className="space-y-3 pt-6">
          {overviewQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading devices…</p>
          ) : devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No devices registered yet.</p>
          ) : (
            devices.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0 last:pb-0">
                <div>
                  <div className="font-medium">{d.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {d.type} · last active {fmtDate(d.lastActiveAt)}
                  </div>
                </div>
                <Badge variant={d.sharingStatus === "active" ? "default" : "secondary"}>
                  {d.sharingStatus}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function HistorySection() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const valid = Boolean(from && to && from <= to);
  const historyQuery = trpc.tracking.history.useQuery(
    { from: new Date(`${from}T00:00:00`), to: new Date(`${to}T23:59:59.999`) },
    { enabled: valid }
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Location history</h1>
        <p className="text-sm text-muted-foreground">
          Points your devices shared in the selected range — visible to you only.
        </p>
      </div>
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="hist-from">From</Label>
              <Input id="hist-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hist-to">To</Label>
              <Input id="hist-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          {historyQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading history…</p>
          ) : historyQuery.error ? (
            <p className="text-sm text-destructive">{historyQuery.error.message}</p>
          ) : (historyQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No locations in this range.</p>
          ) : (
            <ul className="divide-y text-sm">
              {(historyQuery.data ?? []).slice().reverse().map((loc) => (
                <li key={loc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-mono">{fmtCoords(loc.latitude, loc.longitude)}</span>
                  <span className="text-muted-foreground">
                    {fmtDate(loc.recordedAt)}
                    {loc.accuracy != null ? ` · ±${Math.round(Number(loc.accuracy))}m` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function NotificationsSection() {
  const overviewQuery = trpc.tracking.overview.useQuery();
  const familyQuery = trpc.family.overview.useQuery();
  const active = !!overviewQuery.data?.activeSession;
  const groups = familyQuery.data?.length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="text-sm text-muted-foreground">
          Sharing events (sessions started or stopped, invites accepted) are
          surfaced to the people involved — notification text never contains
          coordinates.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="size-4" /> Right now
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>{active ? "Your sharing session is active." : "Sharing is off. Nobody can see your location."}</p>
          <p className="text-muted-foreground">
            You belong to {groups} group(s). Members only see a position while
            that member has an active sharing session.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function PrivacySection() {
  const overviewQuery = trpc.tracking.overview.useQuery();
  const data = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
        <p className="text-sm text-muted-foreground">
          Consent-based by design: off by default, visible controls, easy stop.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4" /> How your location is handled
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>• Sharing is disabled until you explicitly start a session.</p>
          <p>• Positions are only visible to members of your groups, and only from active sessions.</p>
          <p>• Stopping sharing ends the session immediately; later positions are not recorded.</p>
          <p>• Your history above is tied to your account and shows only points you shared.</p>
          <p className="pt-2 text-foreground">
            Current status:{" "}
            <Badge variant={data?.activeSession ? "default" : "secondary"}>
              {data?.activeSession ? "Sharing active" : "Sharing off"}
            </Badge>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function SettingsSection() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Your profile and app preferences.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SettingsIcon className="size-4" /> Profile
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-1 text-sm">
            <div className="flex gap-2">
              <dt className="w-24 text-muted-foreground">Name</dt>
              <dd>{user?.name ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 text-muted-foreground">Email</dt>
              <dd>{user?.email ?? "—"}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={toggleTheme}>
              Theme: {theme} — switch
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                await logout();
                window.location.href = "/";
              }}
            >
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function AuthedHome() {
  const [location] = useLocation();
  return (
    <DashboardLayout>
      {location === "/live" ? (
        <LiveSection />
      ) : location === "/family" ? (
        <FamilySection />
      ) : location === "/devices" ? (
        <DevicesSection />
      ) : location === "/history" ? (
        <HistorySection />
      ) : location === "/notifications" ? (
        <NotificationsSection />
      ) : location === "/privacy" ? (
        <PrivacySection />
      ) : location === "/settings" ? (
        <SettingsSection />
      ) : (
        <OverviewSection />
      )}
    </DashboardLayout>
  );
}

/* ------------------------------------------------------------------ */
/* public landing                                                     */
/* ------------------------------------------------------------------ */

function Landing() {
  const features = [
    {
      icon: ShieldCheck,
      title: "Consent first",
      text: "Sharing is off by default. You choose who is in your circle and when sharing starts.",
    },
    {
      icon: MapPin,
      title: "Live location",
      text: "Send your position when it matters, to the people you trust — nobody else.",
    },
    {
      icon: History,
      title: "Your history",
      text: "See exactly what you shared and when, in a private location history.",
    },
    {
      icon: EyeOff,
      title: "Stop anytime",
      text: "One tap ends the session. After that, no new positions are recorded.",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold">
          <MapPin className="size-5" /> FamilyTrack
        </div>
        <Button onClick={() => startLogin()}>Sign in</Button>
      </header>

      <section className="py-20 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Your circle, on your terms
        </h1>
        <p className="mx-auto max-w-2xl pt-4 text-lg text-muted-foreground">
          Consent-based location sharing for trusted families and friends.
          Sharing stays off until you choose otherwise — and stops the moment
          you say so.
        </p>
        <div className="flex justify-center gap-3 pt-8">
          <Button size="lg" onClick={() => startLogin()}>
            Get started
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href="#how">How it works</a>
          </Button>
        </div>
      </section>

      <section id="how" className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <Card key={f.title}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <f.icon className="size-5" /> {f.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{f.text}</CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 pb-20 md:grid-cols-3">
        {[
          ["1. Sign in", "Use the platform sign-in. Your profile stays tied to your account only."],
          ["2. Create a group", "Name your family circle and share an invite code with the people you trust."],
          ["3. Share when it matters", "Start a session on a device, send your live location, stop when you arrive."],
        ].map(([title, text]) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle className="text-base">{title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{text}</CardContent>
          </Card>
        ))}
      </section>

      <footer className="border-t pt-6 pb-4 text-center text-sm text-muted-foreground">
        FamilyTrack — consent-based location sharing. No position is recorded
        while sharing is off.
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function Home() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading FamilyTrack…
      </div>
    );
  }

  if (!user) return <Landing />;
  return <AuthedHome />;
}
