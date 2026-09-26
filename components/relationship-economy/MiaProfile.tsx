"use client";

import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CanonicalRelationshipProfile, {
  type RelationshipProfileActions,
} from "@/components/relationship-profile/CanonicalRelationshipProfile";
import { MIA_GIFTS } from "@/lib/miaRelationshipEconomy";
import { mapMiaRelationshipProfile } from "@/lib/miaRelationshipProfile";
import { useMiaDemoEconomy } from "./useMiaDemoEconomy";

export default function MiaProfile() {
  const economy = useMiaDemoEconomy();
  const model = mapMiaRelationshipProfile(economy.state);
  const actions: RelationshipProfileActions = {
    startRelationship: () => {
      window.location.href = "/creator/mia/chat";
    },
    continueConversation: () => {
      window.location.href = "/creator/mia/chat";
    },
    subscribe: () => {
      economy.subscribe();
    },
    sendGift: (giftId) => {
      const gift = MIA_GIFTS.find((item) => item.id === giftId);
      if (!gift) throw new Error("That Gift is not available.");
      economy.addGift(gift.id);
      return `${gift.emoji} ${gift.receipt}`;
    },
  };

  function resetDemo() {
    if (!window.confirm("Reset Mia’s local demo? This clears the mock subscription and Gifts in this browser.")) return;
    economy.reset();
  }

  return (
    <>
      <Nav />
      <main>
        {!economy.ready && <p role="status">Loading Mia’s local demo…</p>}
        <CanonicalRelationshipProfile
          model={model}
          actions={actions}
          demoControls={{
            ready: economy.ready,
            error: economy.error,
            subscribed: economy.state.subscribed,
            onSetSubscribed: economy.setMockSubscription,
            onReset: resetDemo,
          }}
        />
      </main>
      <Footer />
    </>
  );
}