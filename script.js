const STOP_WORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "if", "in", 
    "into", "is", "it", "no", "not", "of", "on", "or", "such", "that", "the", 
    "their", "then", "there", "these", "they", "this", "to", "was", "will", 
    "with", "from", "your", "you", "i", "we", "he", "she", "has", "have", "had",
    "can", "could", "would", "should", "what", "which", "who", "when", "where", "why",
    "how", "all", "any", "both", "each", "few", "more", "most", "other", "some", "very", "can", "into", "it's"
]);

// Helper to split text into sentences
function splitSentences(text) {
    // Use a compatible regex to split by sentence endings
    const rawSentences = text.replace(/([.!?])\s+/g, "$1|").split("|");
    return rawSentences.map(s => s.trim()).filter(s => s.length > 0);
}

// Very basic topic extraction: find the most prominent non-stop word
function extractTopic(sentence) {
    // Remove punctuation
    const cleanSentence = sentence.replace(/[^\w\s]/gi, '').toLowerCase();
    const words = cleanSentence.split(/\s+/);
    
    const wordCounts = {};
    let maxWord = "";
    let maxCount = 0;
    
    // Tally words ignoring stopwords
    for (const word of words) {
        if (!STOP_WORDS.has(word) && word.length > 2) {
            wordCounts[word] = (wordCounts[word] || 0) + 1;
            // Also weigh by word length as a naive proxy for importance
            const score = wordCounts[word] * (word.length * 0.1); 
            if (score > maxCount) {
                maxCount = score;
                maxWord = word;
            }
        }
    }
    
    return maxWord.length > 0 ? maxWord : "[unknown]";
}

// D3 colors
const colorScale = d3.scaleOrdinal(d3.schemeCategory10);
let simulation = null;

function renderGraph(sentences, topics) {
    const container = document.getElementById('network-container');
    
    // Hide placeholder text and show container
    const placeholder = document.getElementById('placeholder-text');
    if (placeholder) {
        placeholder.style.display = 'none';
    }
    container.style.display = 'block';

    // Clear previous D3 SVG
    d3.select("#network-container").selectAll("*").remove();
    if (simulation) simulation.stop();

    const width = container.clientWidth || Math.min(window.innerWidth - 100, 800);
    const height = container.clientHeight || 500;

    // Build Nodes and Edges
    const nodesMap = new Map();
    const edgesList = [];
    
    // Create nodes
    for (let i = 0; i < topics.length; i++) {
        const topic = topics[i];
        if (!nodesMap.has(topic)) {
            nodesMap.set(topic, {
                id: topic,
                label: topic,
                radius: 20,
                mentions: 1,
                color: colorScale(topic)
            });
        } else {
            const existing = nodesMap.get(topic);
            existing.mentions += 1;
            existing.radius = Math.min(50, 20 + existing.mentions * 4);
        }
    }
    
    // Create edges (transitions between sentences)
    for (let i = 0; i < topics.length - 1; i++) {
        const source = topics[i];
        const target = topics[i+1];
        
        if (source !== target) {
            edgesList.push({
                source: source,
                target: target
            });
        }
    }
    
    const nodesData = Array.from(nodesMap.values());
    const linksData = edgesList;

    const zoom = d3.zoom()
        .scaleExtent([0.3, 4])
        .on("zoom", (event) => g.attr("transform", event.transform));

    const svg = d3.select("#network-container")
        .append("svg")
        .attr("class", "d3-svg")
        .attr("viewBox", [0, 0, width, height])
        .call(zoom)
        .on("click", (event) => {
            // Un-hover on background click
            if (event.target.tagName === 'svg') {
                svg.classed("is-hovering", false);
                svg.attr("data-active-node", null);
                svg.selectAll(".node").classed("hovered", false);
                svg.selectAll(".link").classed("hovered-link", false);
            }
        });

    // Defs for arrow markers
    svg.append("defs").selectAll("marker")
        .data(["arrow"])
        .join("marker")
        .attr("id", d => d)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 8)
        .attr("refY", 0)
        .attr("markerWidth", 6)
        .attr("markerHeight", 6)
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-5L10,0L0,5")
        .attr("fill", "var(--text-secondary)");

    const g = svg.append("g");

    // Initialize Force Simulation
    simulation = d3.forceSimulation(nodesData)
        .force("link", d3.forceLink(linksData).id(d => d.id).distance(150))
        .force("charge", d3.forceManyBody().strength(-600))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius(d => d.radius + 15));

    // Draw Links
    const link = g.append("g")
        .selectAll("line")
        .data(linksData)
        .join("line")
        .attr("class", "link")
        .attr("marker-end", "url(#arrow)");

    // Draw Nodes
    const node = g.append("g")
        .selectAll("g")
        .data(nodesData)
        .join("g")
        .attr("class", "node")
        .call(d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended));

    // Elastic entry animation for bubbles
    node.append("circle")
        .attr("r", 0)
        .attr("fill", d => d.color)
        .transition()
        .duration(800)
        .ease(d3.easeElasticOut)
        .attr("r", d => d.radius);

    // Text labels
    node.append("text")
        .attr("class", "node-label")
        .text(d => d.label)
        .attr("text-anchor", "middle")
        .attr("dy", d => d.radius + 20)
        .style("opacity", 0)
        .transition()
        .delay(300)
        .duration(600)
        .style("opacity", 1);

    node.append("title")
        .text(d => `Topic: ${d.label}\nMentions: ${d.mentions}`);

    // Update positions on tick
    simulation.on("tick", () => {
        link.each(function(d) {
            const dx = d.target.x - d.source.x;
            const dy = d.target.y - d.source.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > 0) {
                const targetPadding = d.target.radius + 5;
                const ratio = (dist - targetPadding) / dist;
                
                d3.select(this)
                    .attr("x1", d.source.x)
                    .attr("y1", d.source.y)
                    .attr("x2", d.source.x + dx * ratio)
                    .attr("y2", d.source.y + dy * ratio);
            }
        });

        node.attr("transform", d => `translate(${d.x},${d.y})`);
    });

    // Click node to highlight connections
    node.on("click", (event, d) => {
        event.stopPropagation(); // prevent background click
        const isActive = svg.attr("data-active-node") === d.id;
        
        if (isActive) {
            svg.classed("is-hovering", false);
            svg.attr("data-active-node", null);
            svg.selectAll(".node").classed("hovered", false);
            link.classed("hovered-link", false);
        } else {
            svg.classed("is-hovering", true);
            svg.attr("data-active-node", d.id);
            
            // Mark connected nodes and links as hovered
            svg.selectAll(".node").classed("hovered", n => n.id === d.id || linksData.some(l => (l.source.id === d.id && l.target.id === n.id) || (l.target.id === d.id && l.source.id === n.id)));
            link.classed("hovered-link", l => l.source.id === d.id || l.target.id === d.id);
        }
    });

    // Drag behavior
    function dragstarted(event, d) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
        d3.select(this).select("circle").style("filter", "drop-shadow(0 0 20px var(--accent-color))");
    }
    
    function dragged(event, d) {
        d.fx = event.x;
        d.fy = event.y;
    }
    
    function dragended(event, d) {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
        d3.select(this).select("circle").style("filter", null); // Reset to CSS default
    }
}

document.getElementById('analyze-btn').addEventListener('click', () => {
    const text = document.getElementById('text-input').value;
    if (!text.trim()) {
        alert("Please enter some text to analyze.");
        return;
    }
    
    const analyzeBtn = document.getElementById('analyze-btn');
    analyzeBtn.innerHTML = `Analyzing...`;
    
    // Simulate slight delay for effect
    setTimeout(() => {
        const sentences = splitSentences(text);
        const topics = sentences.map(extractTopic);
        
        if (topics.length === 0) {
            alert("Could not extract any valid topics from the text. Try using more descriptive words.");
            analyzeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> Analyze Text`;
            return;
        }

        renderGraph(sentences, topics);
        
        document.getElementById('graph-container').classList.add('active');
        
        analyzeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> Re-Analyze`;
    }, 400);
});

document.getElementById('clear-btn').addEventListener('click', () => {
    document.getElementById('text-input').value = '';
    
    // Reset D3 simulation and clear SVG
    if (simulation) {
        simulation.stop();
        simulation = null;
    }
    d3.select("#network-container").selectAll("*").remove();
    
    document.getElementById('graph-container').classList.remove('active');
    
    document.getElementById('network-container').style.display = 'none';

    const placeholder = document.getElementById('placeholder-text');
    if (placeholder) {
        placeholder.style.display = 'flex';
    }
    
    document.getElementById('analyze-btn').innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> Analyze Text`;
});

