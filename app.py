from flask import Flask, render_template, jsonify, request
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import time
from datetime import datetime

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION_SECONDS = 600  # 10 minutes

# Simple in-memory cache
feed_cache = {
    "data": None,
    "timestamp": 0
}

def clean_element_text(html_content):
    """Helper to convert HTML content into clean, formatted plain text."""
    if not html_content:
        return ""
    soup = BeautifulSoup(html_content, 'html.parser')
    
    # Preprocess lists to make them look nice in text
    for ul in soup.find_all('ul'):
        for li in ul.find_all('li'):
            li.insert_before('\n- ')
            
    for ol in soup.find_all('ol'):
        for i, li in enumerate(ol.find_all('li')):
            li.insert_before(f'\n{i+1}. ')

    text = soup.get_text(separator=' ')
    # Clean up double spaces/newlines
    lines = [line.strip() for line in text.split('\n')]
    cleaned_lines = [line for line in lines if line]
    return " ".join(cleaned_lines)

def fetch_and_parse_feed():
    try:
        # Fetch the feed
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=10)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        # Feed metadata
        feed_title = root.find('atom:title', ns).text if root.find('atom:title', ns) is not None else "BigQuery Release Notes"
        feed_updated = root.find('atom:updated', ns).text if root.find('atom:updated', ns) is not None else ""
        feed_link = root.find('atom:link[@rel="self"]', ns).attrib.get('href', FEED_URL) if root.find('atom:link[@rel="self"]', ns) is not None else FEED_URL
        
        notes = []
        entries = root.findall('atom:entry', ns)
        
        for entry in entries:
            date_title = entry.find('atom:title', ns).text
            entry_id = entry.find('atom:id', ns).text
            entry_updated = entry.find('atom:updated', ns).text
            
            # Extract link
            link_elem = entry.find('atom:link', ns)
            link_href = link_elem.attrib.get('href', "") if link_elem is not None else ""
            
            # Extract content
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ""
            
            if not content_html:
                continue
                
            # Parse individual updates inside this entry using BeautifulSoup
            soup = BeautifulSoup(content_html, 'html.parser')
            current_type = None
            current_elements = []
            updates_in_entry = []
            
            # Feed content is structured with <h3> tags specifying update types
            # (e.g. <h3>Feature</h3>, <h3>Changed</h3>) followed by description elements.
            for child in soup.contents:
                if child.name == 'h3':
                    if current_type is not None and current_elements:
                        html_str = "".join(str(e) for e in current_elements)
                        updates_in_entry.append((current_type, html_str))
                    current_type = child.get_text(strip=True)
                    current_elements = []
                else:
                    current_elements.append(child)
            
            # Handle the last update block in the content
            if current_type is not None and current_elements:
                html_str = "".join(str(e) for e in current_elements)
                updates_in_entry.append((current_type, html_str))
                
            # If no <h3> header was found, treat the entire content as one update
            if not updates_in_entry and soup.get_text(strip=True):
                updates_in_entry.append(("Update", content_html))
                
            # Convert parsed updates to structured objects
            for idx, (utype, uhtml) in enumerate(updates_in_entry):
                utext = clean_element_text(uhtml)
                notes.append({
                    "id": f"{entry_id}#{idx}",
                    "date": date_title,
                    "updated": entry_updated,
                    "link": link_href if link_href else f"https://docs.cloud.google.com/bigquery/docs/release-notes#{date_title.replace(' ', '_')}",
                    "type": utype,
                    "html": uhtml,
                    "text": utext
                })
                
        # Prepare cache structure
        parsed_data = {
            "feed_title": feed_title,
            "feed_updated": feed_updated,
            "feed_link": feed_link,
            "fetched_at": datetime.now().isoformat(),
            "notes": notes
        }
        
        return parsed_data, None
    except Exception as e:
        return None, str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    # Return cache if valid and refresh not requested
    if not force_refresh and feed_cache["data"] and (now - feed_cache["timestamp"] < CACHE_DURATION_SECONDS):
        return jsonify({
            "status": "success",
            "source": "cache",
            "data": feed_cache["data"]
        })
        
    # Fetch fresh data
    data, error = fetch_and_parse_feed()
    if error:
        # If fetch fails but we have cached data, fall back to cache
        if feed_cache["data"]:
            return jsonify({
                "status": "warning",
                "message": f"Failed to refresh: {error}. Loaded from cache.",
                "source": "cache_fallback",
                "data": feed_cache["data"]
            })
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch release notes: {error}"
        }), 500
        
    # Update cache
    feed_cache["data"] = data
    feed_cache["timestamp"] = now
    
    return jsonify({
        "status": "success",
        "source": "network",
        "data": data
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
