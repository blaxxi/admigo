import AmericanExpress from "@thesvg/react/american-express";
import Facebook from "@thesvg/react/facebook";
import Github from "@thesvg/react/github";
import Instagram from "@thesvg/react/instagram";
import Linkedin from "@thesvg/react/linkedin";
import Mastercard from "@thesvg/react/mastercard";
import Telegram from "@thesvg/react/telegram";
import Tiktok from "@thesvg/react/tiktok";
import Visa from "@thesvg/react/visa";
import X from "@thesvg/react/x";
import Youtube from "@thesvg/react/youtube";
import { createElement } from "react";
import type { AdmigoAppProps } from "@admigo/ui";

type Marks = NonNullable<NonNullable<AdmigoAppProps["display"]>["marks"]>;

function LinkedinMark(props: { readonly className?: string; readonly "aria-hidden"?: boolean }) {
    return createElement(Linkedin, props);
}

export const marks = {
    "orders.payment.brand": {
        visa: { icon: Visa, dark: "mono" },
        mastercard: { icon: Mastercard },
        amex: { icon: AmericanExpress },
    },
    "customers.socials.network": {
        x: { icon: X, light: "mono", dark: "mono" },
        instagram: { icon: Instagram },
        linkedin: { icon: LinkedinMark },
        facebook: { icon: Facebook },
        tiktok: { icon: Tiktok, light: "mono", dark: "mono" },
        youtube: { icon: Youtube },
        github: { icon: Github, light: "mono", dark: "mono" },
        telegram: { icon: Telegram },
    },
} as const satisfies Marks;
