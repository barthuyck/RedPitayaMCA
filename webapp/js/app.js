(function(MCPHA, $, undefined) {
    
    // MCPHA configuration
    MCPHA.config = {};
    MCPHA.config.MCPHA_id = 'mcpha';
    MCPHA.config.MCPHA_url = '/bazaar?start=' + MCPHA.config.MCPHA_id + '?' + location.search.substr(1);
    MCPHA.config.socket_url = 'ws://' + window.location.hostname + ':9002';

    // WebSocket
    MCPHA.ws = null;

    // Plot
    MCPHA.plot = {};

    // Signal stack
    MCPHA.signalStack = [];

    // Parameters
    MCPHA.processing = false;
	
	
	MCPHA.channel = 0;

    // Status tracking
    MCPHA.status = 0;
    MCPHA.last_sent_status = null;
	MCPHA.isAcquiring = false;

    // Channel settings
    MCPHA.isLogScale = true; // logaritmic Y-axis
	MCPHA.exposureTime = 0;
	MCPHA.isNegativeCH = [false, false];
	MCPHA.isSynchronoushistogram = false;
	MCPHA.isThreshold = false;
	
	
    MCPHA.decimation = [4,4];
    MCPHA.bincount = 4096;
    MCPHA.delay = [100,100];
    //MCPHA.baselineval = [0, 0];
    //MCPHA.baselineauto = [false, false];
    MCPHA.threshold_min = [20, 20];
    MCPHA.threshold_max = [4090, 4090];
	

    // Saved results
    MCPHA.savedSignals = [];
	
	let timerInterval = null;
	let endTime = null;
	let remainingMs = 0;
	let isRunning = false;
	let timerExposureTime = 0;





    // Starts template MCPHAlication on server
    MCPHA.startMCPHA = function() {

        $.get(MCPHA.config.MCPHA_url)
            .done(function(dresult) {
                if (dresult.status == 'OK') {
                    MCPHA.connectWebSocket();
                } else if (dresult.status == 'ERROR') {
                    console.log(dresult.reason ? dresult.reason : 'Could not start the MCPHAlication (ERR1)');
                    MCPHA.startMCPHA();
                } else {
                    console.log('Could not start the MCPHAlication (ERR2)');
                    MCPHA.startMCPHA();
                }
            })
            .fail(function() {
                console.log('Could not start the MCPHAlication (ERR3)');
                MCPHA.startMCPHA();
            });
    };




    MCPHA.connectWebSocket = function() {

		let binParser = new BinarySignalParser();

        //Create WebSocket
        if (window.WebSocket) {
            MCPHA.ws = new WebSocket(MCPHA.config.socket_url);
            MCPHA.ws.binaryType = "arraybuffer";
        } else if (window.MozWebSocket) {
            MCPHA.ws = new MozWebSocket(MCPHA.config.socket_url);
            MCPHA.ws.binaryType = "arraybuffer";
        } else {
            console.log('Browser does not support WebSocket');
        }


        // Define WebSocket event listeners
        if (MCPHA.ws) {

            MCPHA.ws.onopen = function() {
                $('#hello_message').text("Multichannel Pulse Height Analyzer.");
                console.log('Socket opened');
            };

            MCPHA.ws.onclose = function() {
                console.log('Socket closed');
            };

            MCPHA.ws.onerror = function(ev) {
                $('#hello_message').text("Connection error");
                console.log('Websocket error: ', ev);         
            };

            MCPHA.ws.onmessage = function(ev) {
                console.log('Message recieved');

                //Capture signals
                if (MCPHA.processing) {
                    return;
                }
                MCPHA.processing = true;

                try {
					console.log('Message conversion started');
					let receive = binParser.convert(ev.data)

              	    //Recieve signals

                    if (receive.signals) {
                        MCPHA.signalStack.push(receive.signals);
                    }
                    MCPHA.processing = false;
                } catch (e) {
                    MCPHA.processing = false;
                    console.log(e);
                } finally {
                    MCPHA.processing = false;
                }
            };
        }
    };




    // Processes newly received data for signals
    MCPHA.processSignals = function(new_signals) {

        var pointsHistogram = [];

        // Draw signals
        for (sig_name in new_signals) {

			console.log(sig_name);
            // Ignore empty signals
            if (new_signals[sig_name].size == 0) continue;

            var points = [];
			//var pointss = [];
            for (var i = 0; i < new_signals[sig_name].size; i++) {
				if (sig_name === "HISTOGRAM"){
                    points.push([i, new_signals[sig_name].value[i]]);
				}
				/*if (sig_name === "STSSTATUS"){
                    pointss.push([i, new_signals[sig_name].value[i]]);
				}*/
            }

            pointsHistogram.push(points);	

        }
		
		MCPHA.savedSignals = new_signals

        // Update graph
		
		var yaxis = MCPHA.plot.getAxes().yaxis.options;

		if (MCPHA.isLogScale) {
			// Logaritmische schaal (basis 10)
			var minLimit = 0.1; // Ondergrens tegen <= 0 (pas aan naar wens)

			yaxis.transform = function(v) {
				return Math.log10(Math.max(v, minLimit));
			};
			yaxis.inverseTransform = function(v) {
				return Math.pow(10, v);
			};

			// Dynamische tick-generator op basis van actuele min en max
			yaxis.ticks = function(axis) {
				var res = [];
				// Bepaal de laagste en hoogste macht van 10 binnen het zichtbare bereik
				var minExp = Math.floor(Math.log10(Math.max(axis.min, minLimit)));
				var maxExp = Math.ceil(Math.log10(Math.max(axis.max, minLimit)));

				for (var exp = minExp; exp <= maxExp; exp++) {
					var val = Math.pow(10, exp);
					// Rond af om zwevendekomma-foutjes (zoals 0.010000000000000002) te voorkomen
					val = parseFloat(val.toPrecision(2));
					res.push(val);
				}
				return res;
			};
			
			// Wetenschappelijke notatie voor de labels
			yaxis.tickFormatter = function(val, axis) {
				if (val === 0) return "0";
				return val.toExponential(1); // Geeft bijv. "1e-3" of "1e+2"
			};
			
		} else {
			// Terug naar standaard lineaire schaal
			yaxis.transform = null;
			yaxis.inverseTransform = null;
			yaxis.ticks = null; // Laat Flot weer automatisch verdelen
		}
		
        var axes = MCPHA.plot.getAxes();
		axes.yaxis.options.max = null;
		MCPHA.plot.setData(pointsHistogram);		
        MCPHA.plot.resize();
        MCPHA.plot.setupGrid();
        MCPHA.plot.draw();
    };




    //Handler
    MCPHA.signalHandler = function() {
        if (MCPHA.signalStack.length > 0) {
            MCPHA.processSignals(MCPHA.signalStack[0]);
            MCPHA.signalStack.splice(0, 1);
        }
        if (MCPHA.signalStack.length > 2)
            MCPHA.signalStack.length = [];
		
		if (MCPHA.isAcquiring){
			MCPHA.sendCommand(11, MCPHA.channel, 0); // code, kanaal, startcommmando
			MCPHA.sendCommand(12, MCPHA.channel, 0);			
		} 
		
    }
	
    setInterval(MCPHA.signalHandler, 500);
	
	
	MCPHA.sendCommand = function(code, chan, data) {
        var msg = {
            parameters:{
                "COMMAND_CODE": {value: code},
                "COMMAND_CHAN": {value: chan},
                "COMMAND_DATA": {value: data},
            }
        }
        var serialized = JSON.stringify(msg);
        MCPHA.ws.send(serialized);
		console.log('send command: ', code, ' ', chan, ' ', data);
    };
	
	    //Read value
    MCPHA.startAquisition = function() {
		
		timerExposureTime = Math.round(
            parseInt($('#hours'  ).val())*3600 +
            parseInt($('#minutes').val())*60 +
            parseInt($('#seconds').val())*1
        );		
		MCPHA.exposureTime = timerExposureTime; // *125000*1000;
		
		if(MCPHA.isAcquiring){
			MCPHA.stopAcquiring();			
		} 
		else{
			MCPHA.isAcquiring = true;
			MCPHA.setDecimation(MCPHA.decimation[MCPHA.channel]);	// MCPHA.sendCommand(4, 0, 4); // code, kanaal, decimatie
		
			MCPHA.sendCommand(5, 0, 0); // code, kanaal, setNegator = false
			MCPHA.sendCommand(5, 1, 0); // code, kanaal, setNegator = false
			MCPHA.sendCommand(6, MCPHA.channel, 100); // code, kanaal, delay
			if(MCPHA.isThreshold){
				MCPHA.sendCommand(7, MCPHA.channel, MCPHA.threshold_min[MCPHA.channel]); // code, kanaal, min bin nummer				
				MCPHA.sendCommand(8, MCPHA.channel, MCPHA.threshold_max[MCPHA.channel]); // code, kanaal, max bin nummer
			}
			else{
				MCPHA.sendCommand(7, MCPHA.channel, 20); // code, kanaal, min bin nummer
				$("#threshold_min").val(20);
				MCPHA.sendCommand(8, MCPHA.channel, 4095); // code, kanaal, max bin nummer
				$("#threshold_max").val(4095);				
			}
			
			MCPHA.sendCommand(9, MCPHA.channel, MCPHA.exposureTime); // code, kanaal, timer - set timer
			MCPHA.sendCommand(10, MCPHA.channel, 1); // code, kanaal, startcommmando - set timer mode (0 for stop, 1 for running)
			MCPHA.sendCommand(1, MCPHA.channel, 0); // reset corresponding timer
			
			$("#Start_button").text("Pause");			
			
			// $('#value').text(parseFloat(100.222).toFixed(3) + "ns");
			$("#Reset_button,#Save_hist_button,#Save_figure_button,#channelselection, #hours, #minutes, #seconds, #negativeCH1, #negativeCH2, #synchronoushistogram, #decimation, #threshold").prop('disabled', true);
			$("#Reset_button,#Save_hist_button,#Save_figure_button").css("color", "grey");
			
		}
		// timer
		if (!isRunning) {
			// Als er nog geen resterende tijd is (nieuwe start), lees het input-veld uit
			if (remainingMs <= 0) {
				let durationSec = timerExposureTime;
				if (isNaN(durationSec) || durationSec <= 0) {
					alert("Voer een geldig aantal seconden in.");
					return;
				}
				remainingMs = durationSec * 1000;
			}
			MCPHA.startTimer();
		} else {
			MCPHA.pauseTimer();
		}

		

    };
	
	MCPHA.stopAcquiring = function() {
		MCPHA.isAcquiring = false;
		MCPHA.sendCommand(10, MCPHA.channel, 0); // code, kanaal, stopcommmando - set timer mode (0 for stop, 1 for running)
		$("#Start_button").text("(Re)start");
		$("#Reset_button,#Save_hist_button,#Save_figure_button,#channelselection, #hours, #minutes, #seconds, #negativeCH1, #negativeCH2, #synchronoushistogram, #decimation, #threshold").prop('disabled', false);	
		$("#Reset_button,#Save_hist_button,#Save_figure_button").css("color", "black");		
	};
	
	
	MCPHA.resetHistogram = function() {		
		MCPHA.sendCommand(10, MCPHA.channel, 0); // set timer mode (0 for stop, 1 for running)
		
		MCPHA.sendCommand(0, MCPHA.channel, 0); // reset corresponding histogram
		MCPHA.sendCommand(1, MCPHA.channel, 0); // reset corresponding timer		
		
		MCPHA.sendCommand(11, MCPHA.channel, 0); // read again status register
		
		MCPHA.sendCommand(12, MCPHA.channel, 0); // read again histogram to clear screen
		
		MCPHA.stopAndResetTimer();
		// $('#value').text("reset");
    };
	
	MCPHA.setDecimation = function(value){		
		MCPHA.sendCommand(4, 0, value);	// channel is not relevant
		console.log("Decimation factor:", value);			
	}
	
	MCPHA.exportCSV = function(filename) {

        var csv_content = "data:text/csv;charset=utf8,";
        var csv_list = [
            ["Real Time (s):", ""+ MCPHA.savedSignals.TIMER_STATUS.value[MCPHA.channel]],
            ["Channel", "Counts"]
        ];
        for (var i=0, l=MCPHA.savedSignals.HISTOGRAM.value.length; i<l; i++) {
            csv_list.push(
                i+", "+MCPHA.savedSignals.HISTOGRAM.value[i]
            );
        }
        csv_content += csv_list.join("\n");

        var encodedUri = encodeURI(csv_content);
        var link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", filename+".csv");
        document.body.MCPHAendChild(link); // Required for FF

        link.click(); // This will download the data file named "my_data.csv".
        document.body.removeChild(link);
    };
	
	
	
	MCPHA.startTimer = function() {		
		isRunning = true;		

		// Bereken het exacte eindtijdstip op basis van de systeemklok
		endTime = Date.now() + remainingMs;

		// Controleer elke 200ms zodat de seconden strak verspringen zonder vertraging
		timerInterval = setInterval(function() {
			remainingMs = endTime - Date.now();

			if (remainingMs <= 0) {
				clearInterval(timerInterval);
				isRunning = false;
				remainingMs = 0;
				MCPHA.updateDisplay(0);
	
				MCPHA.stopAndResetTimer();
								
				MCPHA.stopAcquiring(); // Action: Stop MCA  
				
				console.log("Tijd is om!");
			} else {
				MCPHA.updateDisplay(remainingMs);
			}
		}, 200);
	};
	
	MCPHA.pauseTimer = function() {
		clearInterval(timerInterval);
		isRunning = false;
		// Sla de exact overgebleven milliseconden op voor bij het hervatten
		remainingMs = Math.max(0, endTime - Date.now());
		
	};
	
	MCPHA.stopAndResetTimer = function(){
		clearInterval(timerInterval);
		isRunning = false;
		remainingMs = 0;		
		
		// Zet display terug naar de waarde in het input-veld
		let initialSec = timerExposureTime || 0;
		MCPHA.updateDisplay(initialSec * 1000);
	};

	MCPHA.updateDisplay = function(ms) {
		let totalSeconds = Math.ceil(ms / 1000);
		
		let hours = Math.floor(totalSeconds / 3600);
		let mins = Math.floor((totalSeconds % 3600) / 60);
		let secs = totalSeconds % 60;

		let formatted = 
			String(hours).padStart(2, '0') + ":" + 
			String(mins).padStart(2, '0') + ":" + 
			String(secs).padStart(2, '0');			
		$('#timer_display').text(formatted);
	};

}(window.MCPHA = window.MCPHA || {}, jQuery));




// Page onload event handler
$(function() {    
    //Init plot
    MCPHA.plot = $.plot($("#placeholder"), [], { 
                series: {
                    shadowSize: 0, // Drawing is faster without shadows
                },
                yaxis: {
                    min: 0,
                    max: 50,
					
                },
                xaxis: {
                    min: 0,
                    max: 4096,
                    show: true,
					tickFormatter: function(val, axis) {
						// Reken index (0..4095) om naar spanning (0..1 V)
						var voltage = val / 4095;
						return voltage.toFixed(2) + " V"; // Geeft bijv. "0.25 V"
					}
                }
    });
	
	$('#threshold_min, #threshold_max').prop('disabled', true);
	$('#decimation').prop('value', MCPHA.decimation[MCPHA.channel]);
	$('#channelselection').prop('value', MCPHA.channel );	
		
	
	// Button click func
    $("#Start_button").click(function() {		
        MCPHA.startAquisition(); 
    });
	
	$("#Reset_button").click(function() {
        MCPHA.resetHistogram(); 
    });
	
	$("#Save_figure_button").click(function() {
        //MCPHA.resetReading(); 
    });
	
	$('#Save_hist_button').click(function() {
        MCPHA.exportCSV("My Histogram.csv");
    });
	
	$('#logscale').on('change', function() {
        MCPHA.isLogScale = $(this).is(":checked");		
    });
	
	$('#threshold').on('change', function() {
        MCPHA.isThreshold = $(this).is(":checked");		
		
		if(MCPHA.isThreshold){
			$('#threshold_min, #threshold_max').prop('disabled', false);
			$("#threshold_min").val(MCPHA.threshold_min[MCPHA.channel]);
			$("#threshold_max").val(MCPHA.threshold_max[MCPHA.channel]);
		}
		else{
			$('#threshold_min, #threshold_max').prop('disabled', true);
			
		}		
    });
	
	$('#threshold_min').on('change', function() {
		MCPHA.threshold_min[MCPHA.channel] = $(this).val();
	});
	
	$('#threshold_max').on('change', function() {
		MCPHA.threshold_max[MCPHA.channel] = $(this).val();
	});
	
	$('#decimation').on('change', function() {
		
		var value = parseInt($('#decimation').val(), 10);
        MCPHA.decimation[MCPHA.channel] = value;
        MCPHA.setDecimation(value);
		$('#value').text("decimatie factor:" + parseInt(value));
		
	});
	
	$('#channelselection').on('change', function() {
		
		var value = parseInt($('#channelselection').val(), 10);
        if (value == 1){
			MCPHA.channel = 1;
		}			
		else{
			MCPHA.channel = 0;
		}
		$("#threshold_min").val(MCPHA.threshold_min[MCPHA.channel]);
		$("#threshold_max").val(MCPHA.threshold_max[MCPHA.channel]);
		$('#decimation').prop('value', MCPHA.decimation[MCPHA.channel]);
		MCPHA.stopAndResetTimer();
		$("#Start_button").text("Start");
		$("#Save_hist_button, #channelselection, #hours, #minutes, #seconds, #negativeCH1, #negativeCH2, #synchronoushistogram, #decimation, #threshold").prop('disabled', false);
		console.log("selected channel: ",value);
	});	
	

	/*$('#negativeCH1').on('change', function() {
        MCPHA.isNegativeCH[0] = $(this).is(":checked");		
    });
	
	$('#negativeCH2').on('change', function() {
        MCPHA.isNegativeCH[1] = $(this).is(":checked");		
    });
	
	$('#synchronoushistogram').on('change', function() {
        MCPHA.isSynchronoushistogram = $(this).is(":checked");		
    });*/	
	
	

    // Start MCPHAlication
    MCPHA.startMCPHA();
});

