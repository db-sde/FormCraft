=== Haikuform ===
Contributors: haikuform
Tags: form, contact form, survey, lead generation, quiz
Requires at least: 6.3
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Put Haikuform forms on any page: a block, a shortcode and an Elementor widget, inline or as a popup, slide-in, side tab, full page or button.

== Description ==

Haikuform makes forms people enjoy filling in, one question at a time. This plugin puts them on your WordPress site in a few clicks.

* **A block** for the block editor: pick one of your forms from a list, or paste its link.
* **A shortcode** for classic editors and page builders: `[haikuform form="https://…" type="popup" button_text="Book a call"]`
* **An Elementor widget**, with the same options.
* **Every embed style**: inline (it grows with the form), popup, slide-in, side tab, full page and button. Popups, slide-ins and full-page forms can open on a click, when the page loads, after a delay or when the visitor scrolls.
* **Paste a link**: a Haikuform link on its own line in a post becomes the form.
* **Page details** (optional, per form): send the page's address, its title and UTM values to the form's hidden fields. Sending the logged-in visitor's name and email is a separate option, off unless you turn it on.
* **Custom domains**: forms on your own domain load from that domain alone.

You need a Haikuform account (there's a free plan). The plugin itself has no paid features, adds no credit of its own to your pages and doesn't track anyone.

= Two ways to use it =

1. **No connection**: paste a form's link into the block or shortcode. It works straight away, and your site never contacts Haikuform.
2. **Connected**: in Settings → Haikuform, paste an API key with only the Read forms permission (make one in Haikuform under Share → WordPress). The block and the widget then list your forms by name.

== External services ==

This plugin connects to Haikuform, the form service at https://haikuform.com, which runs your forms.

* **Visitors loading a form.** On pages that contain a form, the visitor's browser loads the form and Haikuform's embed script from the form's own address (Haikuform's, or your custom domain). That's how the form appears and how its answers reach you. The form's own page says what it collects. If you turn on page details for a form, the page's address, title and UTM values are added to the form's link; if you also turn on visitor details, so are a logged-in visitor's name and email.
* **Listing your forms.** Only after you save an API key, your site sends it to Haikuform to list your forms' names, links and status, when you open the block or widget (the list is kept for 5 minutes) and when you press Test.
* **Pasted links.** When you paste a Haikuform link on its own line in a post, WordPress asks Haikuform's oEmbed address for the form's embed code, as it does for any embeddable link.

Haikuform's terms: https://haikuform.com/legal/terms
Haikuform's privacy policy: https://haikuform.com/legal/privacy

== Installation ==

1. In WordPress, go to Plugins → Add New and search for "Haikuform". Install and activate it.
2. Optional: in Haikuform, open a form's Share page and press **Make a key for WordPress**. Paste the key in WordPress under Settings → Haikuform.
3. Add the **Haikuform form** block to a page, or use the shortcode from the form's Share page.

== Frequently Asked Questions ==

= Do I need an API key? =

No. Paste a form's link and it works. A key only lets you pick forms from a list.

= My form doesn't show. =

If the form has an embed allowlist in Haikuform (Share → Embed), your WordPress site's domain must be on it. A form on your own custom domain also needs that domain under Settings → Haikuform → Form domains (connecting adds it for you).

= Does it work on WordPress.com? =

Installing plugins on WordPress.com needs one of its plans that allow plugins. On any plan, pasting a form's link on its own line works wherever WordPress allows embeds.

= What are the shortcode's options? =

`form` (the form's link), `type` (inline, popup, slider, side_tab, full_page or button), `height` (inline: auto or e.g. 600px), `button_text`, `button_color` (e.g. #c93a23), `trigger` (click, load, delay, scroll or exit), `delay` (seconds), `scroll` (percent), for `trigger="exit"`: `exit_mobile` (scroll-up, time, both or off), `exit_time` (seconds), `cap` (visit, 1d, 7d, 30d, once or always), `min_time` (seconds), `min_scroll` (percent), `pages` and `exclude` (paths such as /pricing*, comma-separated) and `consent` (yes or no), `theme` (a link theme's id), `page_details` and `user_details` (yes or no).

= Can my clients see the plugin's name? =

Visitors never see it: forms on your custom domain load from that domain alone. In WP admin the plugin is called Haikuform.

== Screenshots ==

1. The block, with your forms to pick from.
2. Settings → Haikuform.
3. A form on a page, on a phone.

== Changelog ==

= 1.1.0 =
* Exit-intent popups: popups, slide-ins and full-page forms can open as a visitor is about to leave (block, shortcode `trigger="exit"` and Elementor widget), and Settings → Haikuform can show one form on chosen pages, post types and categories site-wide. Needs Haikuform's Starter plan or above.

= 1.0.0 =
* First release: the block, the shortcode, the Elementor widget and oEmbed links.
