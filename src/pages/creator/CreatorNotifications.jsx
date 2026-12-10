import React from "react";
import useIsMobile from "../../hooks/useIsMobile";
import Notifications from "../dashboard/Notifications";
import NotificationsMobile from "../../components/notifications/mobile/NotificationsMobile";

export default function CreatorNotifications() {
  const isMobile = useIsMobile();

  // Mobile gets the dedicated screen; desktop keeps the existing notifications page
  // so the desktop experience is unchanged.
  if (isMobile) {
    return <NotificationsMobile role="creator" />;
  }

  return <Notifications />;
}

// v487: the brand page lives here too (one file — the code zip has a file limit)
export function BrandNotifications() {
  const isMobile = useIsMobile();
  if (isMobile) return <NotificationsMobile role="brand" />;
  return <Notifications />;
}
