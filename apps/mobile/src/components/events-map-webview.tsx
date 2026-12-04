import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Linking, StyleSheet, useColorScheme, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { BBSR_CENTER, stackOffsetPx } from '@nikl/utils';
import { categoryLook } from '@/lib/explore';
import { space, useNiklTheme } from '@/theme';
import { Button, T } from './ui';
import type { EventsMapProps } from './events-map-types';

/**
 * The lighter Explore map for Expo Go (DECISIONS.md D4): Mapbox GL JS in one WebView, drawn like
 * the website's map (apps/web/src/components/events-map.tsx). Nikl's own builds use the native map.
 *
 * The page is created once. Pins, the open pin and light/dark are sent to it as JSON messages, so
 * filters and search never reload the map. Taps come back with postMessage.
 */

/** Pinned: the same Mapbox GL JS release the website uses. */
const MAPBOX_GL = 'https://api.mapbox.com/mapbox-gl-js/v3.34.2';
const PIN = 36;

/**
 * JSON that is also safe inside a <script> tag and a JavaScript string: event titles are people's
 * text, so "<", ">" and "&" are escaped (no "</script>" can end the script early), as are the two
 * line separators JavaScript treats as new lines.
 */
function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** The page inside the WebView. Only the token, the start position and the first theme are baked in. */
function mapPage(token: string, dark: boolean): string {
  const config = scriptJson({ token, dark, lng: BBSR_CENTER.lng, lat: BBSR_CENTER.lat, zoom: 11.3 });
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${MAPBOX_GL}/mapbox-gl.css">
<style>
html,body,#map{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:var(--bg,#F2F2F5)}
body{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
.map-pin{width:${PIN}px;height:${PIN}px;border-radius:50%;border:2px solid var(--app);background:var(--surface);box-shadow:0 2px 8px rgba(0,0,0,.25);font-size:18px;line-height:1;display:grid;place-items:center;padding:0;margin:0;cursor:pointer;transition:scale .15s,border-color .15s}
.map-pin.selected{scale:1.18;border-color:var(--accent);z-index:2}
@media (prefers-reduced-motion:reduce){.map-pin{transition:none}}
</style></head>
<body><div id="map"></div>
<script>
window.__NIKL__=${config};
window.niklPost=function(m){try{window.ReactNativeWebView.postMessage(JSON.stringify(m))}catch(e){}};
window.niklFailed=false;
window.niklFail=function(){if(window.niklFailed)return;window.niklFailed=true;window.niklPost({type:'failed'})};
window.addEventListener('error',function(e){window.niklPost({type:'log',message:String(e&&e.message||e)})});
</script>
<script src="${MAPBOX_GL}/mapbox-gl.js" onerror="window.niklFail()"></script>
<script>
(function(){
  var C=window.__NIKL__, post=window.niklPost, fail=window.niklFail, gl=window.mapboxgl;
  if(!gl){fail();return;}
  try{if(typeof gl.supported==='function'&&!gl.supported()){fail();return;}}catch(e){}
  function styleFor(d){return d?'mapbox://styles/mapbox/dark-v11':'mapbox://styles/mapbox/light-v11';}
  gl.accessToken=C.token;
  var map, dark=C.dark, loaded=false, lastPin=0, key='', pins=new Map();
  try{
    map=new gl.Map({container:'map',style:styleFor(dark),center:[C.lng,C.lat],zoom:C.zoom,
      attributionControl:false,dragRotate:false,pitchWithRotate:false,touchPitch:false,maxPitch:0,
      renderWorldCopies:false,projection:'mercator',antialias:false,fadeDuration:0});
  }catch(e){fail();return;}
  // Mapbox's terms require the logo and attribution to stay visible.
  map.addControl(new gl.AttributionControl({compact:true}));
  map.touchZoomRotate.disableRotation();
  map.on('load',function(){loaded=true;post({type:'ready'});});
  map.on('error',function(e){
    // A rejected token fails the style before it loads: show the fallback.
    var s=e&&e.error&&e.error.status;
    post({type:'log',message:'map error '+(s||'')+' '+String(e&&e.error&&e.error.message||'')});
    if(!loaded&&(s===401||s===403))fail();
  });
  map.on('click',function(){if(Date.now()-lastPin>500)post({type:'select',id:null});});

  function fit(points){
    if(points.length===1){map.easeTo({center:[points[0].lng,points[0].lat],zoom:14,duration:400});return;}
    if(points.length<2)return;
    var b=new gl.LngLatBounds();
    points.forEach(function(p){b.extend([p.lng,p.lat]);});
    map.fitBounds(b,{padding:{top:70,bottom:170,left:50,right:50},maxZoom:14,duration:400});
  }

  // Called from React Native with the whole state; only what changed is touched.
  window.nikl=function(s){
    var t=s.theme, r=document.documentElement.style;
    r.setProperty('--surface',t.surface);r.setProperty('--app',t.app);r.setProperty('--accent',t.accent);r.setProperty('--bg',t.bg);
    if(t.dark!==dark){dark=t.dark;map.setStyle(styleFor(dark));}
    var wanted={};
    s.points.forEach(function(p){wanted[p.id]=true;});
    pins.forEach(function(v,id){if(!wanted[id]){v.marker.remove();pins.delete(id);}});
    s.points.forEach(function(p){
      var pin=pins.get(p.id);
      if(!pin){
        var el=document.createElement('button');
        el.type='button';el.className='map-pin';
        el.addEventListener('click',function(ev){ev.stopPropagation();lastPin=Date.now();post({type:'select',id:p.id});});
        pin={el:el,marker:new gl.Marker({element:el,offset:[p.dx,p.dy]}).setLngLat([p.lng,p.lat]).addTo(map)};
        pins.set(p.id,pin);
      }else{
        pin.marker.setOffset([p.dx,p.dy]).setLngLat([p.lng,p.lat]);
      }
      // textContent and setAttribute never read text as HTML.
      pin.el.textContent=p.emoji;
      pin.el.setAttribute('aria-label',p.title);
      var on=p.id===s.selectedId;
      pin.el.classList.toggle('selected',on);
      pin.el.setAttribute('aria-pressed',on?'true':'false');
    });
    var k=s.points.map(function(p){return p.id;}).join(',');
    if(k!==key){key=k;fit(s.points);}
  };
})();
</script>
</body></html>`;
}

/**
 * The page's web address. Nothing is loaded from it: it only gives the page a real origin. Without
 * one (plain HTML has the "null" origin) Android's WebView refuses the background workers Mapbox
 * GL JS starts, and the map never draws. It's also the Referer Mapbox sees, so the public token can
 * later be limited to Nikl's own addresses.
 */
const BASE_URL = 'https://nikl.app/';

/** Links inside the map (Mapbox's attribution and feedback) open in the phone's browser; nothing else loads. */
const OUTSIDE_LINK = /^https:\/\/([a-z0-9-]+\.)*(mapbox\.com|openstreetmap\.org)(\/|$)/i;
function openOutside(url: string) {
  if (OUTSIDE_LINK.test(url)) Linking.openURL(url).catch(() => {});
}
function allowLoad(req: WebViewNavigation): boolean {
  // The page itself (iPhones report loading it at its base address).
  if (req.url.startsWith('about:') || req.url === BASE_URL) return true;
  openOutside(req.url);
  return false;
}

/** If the map hasn't drawn by then, offer to try again instead of spinning forever. */
const READY_TIMEOUT_MS = 20_000;

/** After this many crashes of the WebView's page (Android frees it under memory pressure), stop retrying. */
const MAX_RESTARTS = 2;

/** Mapbox GL JS in a WebView, for builds without the native map (Expo Go). Needs a public `pk.` token. */
export function EventsMapWebView({ points, selectedId, onSelect, onShowList, token }: EventsMapProps & { token: string }) {
  const t = useNiklTheme();
  const dark = useColorScheme() === 'dark';
  const web = useRef<ComponentRef<typeof WebView>>(null);
  // Built once: later changes go in by message, so the map is never re-created.
  const [html] = useState(() => mapPage(token, dark));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [restarts, setRestarts] = useState(0);

  // A map that never says it's ready (no internet, an old WebView) gets the fallback with Try again.
  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => setFailed(true), READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ready, failed, restarts]);

  const state = useMemo(
    () =>
      scriptJson({
        points: points.map((p) => {
          const [dx, dy] = stackOffsetPx(p.stack);
          return { id: p.id, lat: p.lat, lng: p.lng, title: p.title, emoji: categoryLook(p.category).emoji, dx, dy };
        }),
        selectedId,
        theme: { dark, surface: t.surface, app: t.app, accent: t.accent, bg: t.surface2 },
      }),
    [points, selectedId, dark, t],
  );

  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.nikl&&window.nikl(${state});true;`);
  }, [ready, state]);

  const onMessage = (e: WebViewMessageEvent) => {
    let message: unknown;
    try {
      message = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (typeof message !== 'object' || message === null) return;
    const { type, id } = message as { type?: unknown; id?: unknown };
    if (type === 'ready') setReady(true);
    else if (type === 'failed') setFailed(true);
    // In development, the page's errors show in the terminal that runs Expo.
    else if (type === 'log' && __DEV__) console.warn('Explore map:', String((message as { message?: unknown }).message ?? ''));
    else if (type === 'select') {
      if (id === null) onSelect(null);
      else if (typeof id === 'string' && points.some((p) => p.id === id)) onSelect(id);
    }
  };

  const restart = () => {
    setReady(false);
    if (restarts >= MAX_RESTARTS) setFailed(true);
    else setRestarts((n) => n + 1);
  };

  if (failed) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.fallback, { backgroundColor: t.surface2 }]}>
        <T variant="small" style={{ textAlign: 'center' }}>
          The map isn’t available right now. The list shows every event.
        </T>
        <View style={styles.fallbackAction}>
          <Button
            label="Try again"
            onPress={() => {
              setFailed(false);
              setReady(false);
              setRestarts((n) => n + 1);
            }}
          />
          {onShowList && <Button label="Show the list" kind="secondary" onPress={onShowList} />}
        </View>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.surface2 }]}>
      <WebView
        key={restarts}
        ref={web}
        source={{ html, baseUrl: BASE_URL }}
        // Static HTML needs "*" here; onShouldStartLoadWithRequest keeps the page from going anywhere else.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={allowLoad}
        onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
        onMessage={onMessage}
        onError={() => setFailed(true)}
        onRenderProcessGone={restart}
        onContentProcessDidTerminate={restart}
        style={[styles.web, { backgroundColor: t.surface2 }]}
        containerStyle={styles.web}
        accessibilityLabel="Map of events in Bhubaneswar. Each pin is an event; the list shows them all."
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        allowsLinkPreview={false}
        setBuiltInZoomControls={false}
        javaScriptCanOpenWindowsAutomatically={false}
        webviewDebuggingEnabled={__DEV__}
      />
      {!ready && (
        <View style={[StyleSheet.absoluteFill, styles.loading]} pointerEvents="none">
          <ActivityIndicator color={t.muted} accessibilityLabel="Loading the map" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1 },
  loading: { alignItems: 'center', justifyContent: 'center' },
  fallback: { alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md },
  fallbackAction: { alignSelf: 'stretch', maxWidth: 320, width: '100%', gap: space.sm },
});
