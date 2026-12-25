import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { PrivateContent } from '@/components/EventActions';
import EventDetail from '@/components/EventDetail';
import { currentUser } from '@/server/auth';
import { appOrigin } from '@/server/config';
import { getStore } from '@/server/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function loadEvent(id: string) {
  const store = getStore();
  const request = new Request(appOrigin(), {
    headers: { cookie: (await cookies()).toString() },
  });
  const user = currentUser(request, store);
  let eventId: string;
  try {
    eventId = decodeURIComponent(id);
  } catch {
    notFound();
  }
  return { event: store.event(eventId, user?.id), user };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { event } = await loadEvent((await params).id);
  if (!event)
    return {
      title: 'Concert unavailable',
      robots: { index: false, follow: false },
    };
  return {
    title: event.title,
    description: event.is_private
      ? 'Your account-private concert record.'
      : event.description,
    robots: event.is_private
      ? { index: false, follow: false }
      : { index: true, follow: true },
    ...(!event.is_private
      ? {
          alternates: {
            canonical: `${appOrigin()}/events/${encodeURIComponent(event.id)}/`,
          },
        }
      : {}),
  };
}

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { event, user } = await loadEvent((await params).id);
  if (!event) notFound();
  const content = <EventDetail event={event} origin={appOrigin()} />;
  return event.is_private && user ? (
    <PrivateContent ownerId={user.id}>{content}</PrivateContent>
  ) : (
    content
  );
}
