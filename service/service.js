/*
 * Фоновий сервіс Rezka TV для LG webOS.
 * Сторінка викликає його через luna-шину; саму роботу робить спільний fetch.js.
 */
var Service = require('webos-service');
var fetch = require('./fetch.js');

var service = new Service('com.homebrew.rezkatv.service');

service.register('request', function (message) {
    fetch.handle(message.payload, function (res) { message.respond(res); });
});
