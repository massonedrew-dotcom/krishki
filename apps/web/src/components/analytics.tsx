"use client";

import { useEffect } from "react";
import Script from "next/script";
import { contactChannel, gtmId, track } from "@/lib/analytics";

const GTM_ID = gtmId(process.env.NEXT_PUBLIC_GTM_ID);

/**
 * Google Tag Manager plus one delegated listener that reports clicks on phone, e-mail, WhatsApp and Telegram links.
 * Renders nothing until NEXT_PUBLIC_GTM_ID holds a valid container id.
 */
export function Analytics() {
  useEffect(() => {
    if (!GTM_ID) return;
    function onClick(e: MouseEvent) {
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      const channel = link ? contactChannel(link.getAttribute("href") ?? "") : null;
      if (channel) track({ event: "contact_click", channel });
    }
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  if (!GTM_ID) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
    </Script>
  );
}
